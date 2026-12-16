#import "NativeVoltra.h"
#import <UIKit/UIKit.h>

#if __has_include("VoltraRuntime/VoltraRuntime-Swift.h")
#import "VoltraRuntime/VoltraRuntime-Swift.h"
#else
#import "VoltraRuntime-Swift.h"
#endif

static NSString *VoltraPromiseErrorCode(NSString *fallbackCode, NSError *error)
{
  if ([error.domain isEqualToString:@"com.callstack.voltra"] && error.code == 4) {
    return @"VOLTRA_RENDERER_MISMATCH";
  }
  // WidgetParameterOptionsTargetError, codes 1–3.
  if ([error.domain isEqualToString:@"com.callstack.voltra.widgetParameterOptions"]) {
    switch (error.code) {
      case 1: return @"VOLTRA_WIDGET_NOT_FOUND";
      case 2: return @"VOLTRA_WIDGET_KIND_MISMATCH";
      case 3: return @"VOLTRA_WIDGET_PARAMETER_NOT_DECLARED";
    }
  }
  return fallbackCode;
}

static void VoltraRejectPromise(RCTPromiseRejectBlock reject, NSString *fallbackCode, NSError *error)
{
  reject(VoltraPromiseErrorCode(fallbackCode, error), error.localizedDescription, error);
}

@interface VoltraLaunchObserver : NSObject
@end

@implementation VoltraLaunchObserver

+ (void)load
{
  [[NSNotificationCenter defaultCenter]
      addObserverForName:UIApplicationDidFinishLaunchingNotification
                  object:nil
                   queue:nil
              usingBlock:^(NSNotification *notification) {
                UIApplication *application = [notification.object isKindOfClass:[UIApplication class]]
                    ? notification.object
                    : [UIApplication sharedApplication];
                [VoltraHeadlessState captureLaunchState:application.applicationState == UIApplicationStateBackground];
              }];
}

@end

@interface NativeVoltra () {
  VoltraModule *_module;
  BOOL _invalidated;
}
@end

@implementation NativeVoltra

@synthesize bundleManager = _bundleManager;

- (instancetype)init
{
  self = [super init];
  if (self) {
    [[NSNotificationCenter defaultCenter] addObserver:self
                                             selector:@selector(applicationWillEnterForeground)
                                                 name:UIApplicationWillEnterForegroundNotification
                                               object:nil];
  }
  return self;
}

- (void)setEventEmitterCallback:(EventEmitterCallbackWrapper *_Nonnull)eventEmitterCallbackWrapper
{
  [super setEventEmitterCallback:eventEmitterCallbackWrapper];

  if (_invalidated) {
    return;
  }

  __weak NativeVoltra *weakSelf = self;
  [self.module startMonitoringWithEventHandler:^(NSString *eventName, NSDictionary *eventData) {
    __strong NativeVoltra *strongSelf = weakSelf;
    if (strongSelf == nil || strongSelf->_invalidated) {
      return;
    }

    if ([eventName isEqualToString:@"interactionsAvailable"]) {
      [strongSelf emitOnInteractionsAvailable:eventData];
    } else if ([eventName isEqualToString:@"dynamicLiveActivityRenderFailed"]) {
      [strongSelf emitOnDynamicLiveActivityRenderFailed:eventData];
    } else if ([eventName isEqualToString:@"stateChange"]) {
      [strongSelf emitOnStateChanged:eventData];
    } else if ([eventName isEqualToString:@"activityTokenReceived"]) {
      [strongSelf emitOnActivityTokenReceived:eventData];
    } else if ([eventName isEqualToString:@"activityPushToStartTokenReceived"]) {
      [strongSelf emitOnActivityPushToStartTokenReceived:eventData];
    } else if ([eventName isEqualToString:@"activityEnablementChanged"]) {
      [strongSelf emitOnActivityEnablementChanged:eventData];
    }
  }];
}

- (VoltraModule *)module
{
  if (!_module) {
    __weak NativeVoltra *weakSelf = self;
    _module = [[VoltraModule alloc] initWithBundleURLProvider:^NSURL * {
      return weakSelf.bundleManager.bundleURL;
    }];
  }
  return _module;
}

- (void)applicationWillEnterForeground
{
  [self.module clearHeadless];
  [self.module drainDynamicLiveActivityRenderFailures];
  [self updateRootAppPropertiesHeadless:NO];
}

- (void)drainDynamicLiveActivityRenderFailures
{
  [self.module drainDynamicLiveActivityRenderFailures];
}

- (void)setDynamicLiveActivityRenderFailureListenerActive:(BOOL)active
{
  [self.module setDynamicLiveActivityRenderFailureListenerActive:active];
}

- (NSArray<NSDictionary *> *)popInteractions:(NSArray *)sources
{
  return [self.module popInteractions:sources];
}

- (NSNumber *)restoreInteractions:(NSArray *)interactions
{
  [self.module restoreInteractions:interactions];
  return @YES;
}

- (UIView *)reactRootViewInView:(UIView *)view
{
  if ([view respondsToSelector:NSSelectorFromString(@"appProperties")] &&
      [view respondsToSelector:NSSelectorFromString(@"setAppProperties:")]) {
    return view;
  }

  for (UIView *subview in view.subviews) {
    UIView *rootView = [self reactRootViewInView:subview];
    if (rootView != nil) {
      return rootView;
    }
  }

  return nil;
}

- (UIView *)reactRootView
{
  id<UIApplicationDelegate> appDelegate = [UIApplication sharedApplication].delegate;
  UIWindow *window = nil;

  if ([appDelegate respondsToSelector:@selector(window)]) {
    window = [appDelegate window];
  }

  if (window == nil) {
    for (UIScene *scene in [UIApplication sharedApplication].connectedScenes) {
      if (![scene isKindOfClass:[UIWindowScene class]]) {
        continue;
      }

      for (UIWindow *sceneWindow in ((UIWindowScene *)scene).windows) {
        if (sceneWindow.isKeyWindow) {
          window = sceneWindow;
          break;
        }
      }

      if (window != nil) {
        break;
      }
    }
  }

  UIView *rootView = window.rootViewController.view;
  return rootView != nil ? [self reactRootViewInView:rootView] : nil;
}

- (void)updateRootAppPropertiesHeadless:(BOOL)isHeadless
{
  dispatch_block_t update = ^{
    UIView *rootView = [self reactRootView];
    if (rootView == nil) {
      return;
    }

    id currentAppProperties = [rootView valueForKey:@"appProperties"];
    NSDictionary *appProperties =
        [currentAppProperties isKindOfClass:[NSDictionary class]] ? currentAppProperties : nil;
    NSMutableDictionary *nextProperties =
        appProperties != nil ? [appProperties mutableCopy] : [NSMutableDictionary dictionary];
    NSNumber *nextValue = @(isHeadless);

    if ([nextProperties[@"isHeadless"] isEqual:nextValue]) {
      return;
    }

    // A normal launch never has the key, and false is the implied default. Writing it would change the surface props
    // and make React Native unmount and remount the whole tree.
    if (!isHeadless && nextProperties[@"isHeadless"] == nil) {
      return;
    }

    nextProperties[@"isHeadless"] = nextValue;
    [rootView setValue:nextProperties forKey:@"appProperties"];
  };

  if ([NSThread isMainThread]) {
    update();
  } else {
    dispatch_async(dispatch_get_main_queue(), update);
  }
}

- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:
    (const facebook::react::ObjCTurboModule::InitParams &)params
{
  return std::make_shared<facebook::react::NativeVoltraSpecJSI>(params);
}

+ (NSString *)moduleName
{
  return @"NativeVoltra";
}

#pragma mark - NativeVoltraSpec

- (void)startLiveActivity:(NSString *)jsonString
                  options:(JS::NativeVoltra::StartVoltraOptions &)options
                  resolve:(RCTPromiseResolveBlock)resolve
                   reject:(RCTPromiseRejectBlock)reject
{
  StartVoltraOptions *opts = [StartVoltraOptions new];
  opts.activityName = options.activityName();
  opts.deepLinkUrl = options.deepLinkUrl();
  opts.channelId = options.channelId();
  if (auto v = options.staleDate()) opts.staleDate = @(v.value());
  if (auto v = options.relevanceScore()) opts.relevanceScore = @(v.value());
  [self.module startLiveActivity:jsonString options:opts completion:^(NSString *activityId, NSError *error) {
    if (error) { VoltraRejectPromise(reject, @"startLiveActivity", error); } else { resolve(activityId); }
  }];
}

- (void)updateLiveActivity:(NSString *)activityId
                jsonString:(NSString *)jsonString
                   options:(JS::NativeVoltra::UpdateVoltraOptions &)options
                   resolve:(RCTPromiseResolveBlock)resolve
                    reject:(RCTPromiseRejectBlock)reject
{
  UpdateVoltraOptions *opts = [UpdateVoltraOptions new];
  if (auto v = options.staleDate()) opts.staleDate = @(v.value());
  if (auto v = options.relevanceScore()) opts.relevanceScore = @(v.value());
  [self.module updateLiveActivity:activityId jsonString:jsonString options:opts completion:^(NSError *error) {
    if (error) { VoltraRejectPromise(reject, @"updateLiveActivity", error); } else { resolve(nil); }
  }];
}

- (void)startDynamicLiveActivity:(NSString *)definitionId
                       propsJson:(NSString *)propsJson
                         options:(JS::NativeVoltra::StartVoltraOptions &)options
                         resolve:(RCTPromiseResolveBlock)resolve
                          reject:(RCTPromiseRejectBlock)reject
{
  StartVoltraOptions *opts = [StartVoltraOptions new];
  opts.activityName = options.activityName();
  opts.deepLinkUrl = options.deepLinkUrl();
  opts.channelId = options.channelId();
  if (auto v = options.staleDate()) opts.staleDate = @(v.value());
  if (auto v = options.relevanceScore()) opts.relevanceScore = @(v.value());
  [self.module startDynamicLiveActivity:definitionId propsJson:propsJson options:opts completion:^(NSString *activityId, NSError *error) {
    if (error) { VoltraRejectPromise(reject, @"startDynamicLiveActivity", error); } else { resolve(activityId); }
  }];
}

- (void)updateDynamicLiveActivity:(NSString *)activityId
                        propsJson:(NSString *)propsJson
                          options:(JS::NativeVoltra::UpdateVoltraOptions &)options
                          resolve:(RCTPromiseResolveBlock)resolve
                           reject:(RCTPromiseRejectBlock)reject
{
  UpdateVoltraOptions *opts = [UpdateVoltraOptions new];
  if (auto v = options.staleDate()) opts.staleDate = @(v.value());
  if (auto v = options.relevanceScore()) opts.relevanceScore = @(v.value());
  [self.module updateDynamicLiveActivity:activityId propsJson:propsJson options:opts completion:^(NSError *error) {
    if (error) { VoltraRejectPromise(reject, @"updateDynamicLiveActivity", error); } else { resolve(nil); }
  }];
}

- (void)endLiveActivity:(NSString *)activityId
                options:(JS::NativeVoltra::EndVoltraOptions &)options
                resolve:(RCTPromiseResolveBlock)resolve
                 reject:(RCTPromiseRejectBlock)reject
{
  EndVoltraOptions *opts = [EndVoltraOptions new];
  if (auto dismissal = options.dismissalPolicy()) {
    DismissalPolicyOptions *policy = [DismissalPolicyOptions new];
    policy.type = dismissal->type();
    if (auto date = dismissal->date()) policy.date = @(date.value());
    opts.dismissalPolicy = policy;
  }
  [self.module endLiveActivity:activityId options:opts completion:^(NSError *error) {
    if (error) { VoltraRejectPromise(reject, @"endLiveActivity", error); } else { resolve(nil); }
  }];
}

- (void)endAllLiveActivities:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  [self.module endAllLiveActivities:^(NSError *error) {
    if (error) { VoltraRejectPromise(reject, @"endAllLiveActivities", error); } else { resolve(nil); }
  }];
}

- (void)getLatestVoltraActivityId:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  resolve([self.module getLatestVoltraActivityId]);
}

- (void)listVoltraActivityIds:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  resolve([self.module listVoltraActivityIds]);
}

- (void)getDynamicLiveActivityDefinitionIds:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  resolve([self.module getDynamicLiveActivityDefinitionIds]);
}

- (NSNumber *)isLiveActivityActive:(NSString *)activityName
{
  return @([self.module isLiveActivityActive:activityName]);
}

- (void)getLiveActivityPushTokens:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  resolve([self.module getLiveActivityPushTokens]);
}

- (void)getLiveActivityPushToStartToken:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  resolve([self.module getLiveActivityPushToStartToken]);
}

- (NSNumber *)areLiveActivitiesEnabled
{
  return @([self.module areLiveActivitiesEnabled]);
}

- (NSNumber *)isHeadless
{
  BOOL isHeadless = [self.module isHeadless];
  [self updateRootAppPropertiesHeadless:isHeadless];
  return @(isHeadless);
}

- (void)preloadImages:(NSArray *)images resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  [self.module preloadImages:images completion:^(NSDictionary *result, NSError *error) {
    if (error) { reject(@"preloadImages", error.localizedDescription, error); } else { resolve(result); }
  }];
}

- (void)reloadLiveActivities:(NSArray *)activityNames resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  [self.module reloadLiveActivities:activityNames completion:^(NSError *error) {
    if (error) { reject(@"reloadLiveActivities", error.localizedDescription, error); } else { resolve(nil); }
  }];
}

- (void)reloadDynamicLiveActivities:(NSArray *)definitionIds resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  [self.module reloadDynamicLiveActivities:definitionIds completion:^{ resolve(nil); }];
}

- (void)clearPreloadedImages:(NSArray *)keys resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  [self.module clearPreloadedImages:keys completion:^{ resolve(nil); }];
}

- (void)updateWidget:(NSString *)widgetId
          jsonString:(NSString *)jsonString
             options:(JS::NativeVoltra::UpdateWidgetOptions &)options
             resolve:(RCTPromiseResolveBlock)resolve
              reject:(RCTPromiseRejectBlock)reject
{
  UpdateWidgetOptions *opts = [UpdateWidgetOptions new];
  opts.deepLinkUrl = options.deepLinkUrl();
  [self.module updateWidget:widgetId jsonString:jsonString options:opts completion:^(NSError *error) {
    if (error) { reject(@"updateWidget", error.localizedDescription, error); } else { resolve(nil); }
  }];
}

- (void)updateDynamicWidget:(NSString *)dynamicWidgetId
     dynamicWidgetPropsJson:(NSString *)dynamicWidgetPropsJson
                    resolve:(RCTPromiseResolveBlock)resolve
                     reject:(RCTPromiseRejectBlock)reject
{
  [self.module updateDynamicWidget:dynamicWidgetId
            dynamicWidgetPropsJson:dynamicWidgetPropsJson
                         completion:^(NSError *error) {
    if (error) {
      NSString *message = [NSString stringWithFormat:@"Failed to update Dynamic Widget '%@': %@",
                                                     dynamicWidgetId,
                                                     error.localizedDescription];
      reject(@"updateDynamicWidget", message, error);
    } else {
      resolve(nil);
    }
  }];
}

- (void)setDynamicWidgetLocale:(NSString *)tag
                       resolve:(RCTPromiseResolveBlock)resolve
                        reject:(RCTPromiseRejectBlock)reject
{
  [self.module setDynamicWidgetLocale:tag completion:^(NSError *error) {
    if (error) {
      reject(@"setDynamicWidgetLocale", error.localizedDescription, error);
    } else {
      resolve(nil);
    }
  }];
}

- (void)setWidgetParameterOptions:(NSString *)widgetId
                        parameter:(NSString *)parameter
                      optionsJson:(NSString *)optionsJson
                          resolve:(RCTPromiseResolveBlock)resolve
                           reject:(RCTPromiseRejectBlock)reject
{
  [self.module setWidgetParameterOptions:widgetId
                               parameter:parameter
                             optionsJson:optionsJson
                              completion:^(NSError *error) {
    if (error) {
      VoltraRejectPromise(reject, @"setWidgetParameterOptions", error);
    } else {
      resolve(nil);
    }
  }];
}

- (void)scheduleWidget:(NSString *)widgetId
          timelineJson:(NSString *)timelineJson
               resolve:(RCTPromiseResolveBlock)resolve
                reject:(RCTPromiseRejectBlock)reject
{
  [self.module scheduleWidget:widgetId timelineJson:timelineJson completion:^(NSError *error) {
    if (error) { reject(@"scheduleWidget", error.localizedDescription, error); } else { resolve(nil); }
  }];
}

- (void)reloadWidgets:(NSArray *)widgetIds resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  [self.module reloadWidgets:widgetIds completion:^{ resolve(nil); }];
}

- (void)clearWidget:(NSString *)widgetId resolve:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  [self.module clearWidget:widgetId completion:^{ resolve(nil); }];
}

- (void)clearAllWidgets:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  [self.module clearAllWidgets:^{ resolve(nil); }];
}

- (void)getActiveWidgets:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  [self.module getActiveWidgets:^(NSArray *result, NSError *error) {
    if (error) { reject(@"getActiveWidgets", error.localizedDescription, error); } else { resolve(result); }
  }];
}

- (void)setWidgetServerUpdate:(NSString *)settingsJson
                     widgetId:(NSString *)widgetId
                      resolve:(RCTPromiseResolveBlock)resolve
                       reject:(RCTPromiseRejectBlock)reject
{
  NSString *error = [self.module setWidgetServerUpdate:settingsJson widgetId:widgetId];
  if (error) {
    reject(@"VOLTRA_INVALID_SERVER_UPDATE_SETTINGS", error, nil);
  } else {
    resolve(nil);
  }
}

- (void)clearWidgetServerUpdate:(NSString *)widgetId
                        resolve:(RCTPromiseResolveBlock)resolve
                         reject:(RCTPromiseRejectBlock)reject
{
  NSString *error = [self.module clearWidgetServerUpdate:widgetId];
  if (error) {
    reject(@"VOLTRA_INVALID_SERVER_UPDATE_SETTINGS", error, nil);
  } else {
    resolve(nil);
  }
}

- (void)getWidgetServerUpdate:(NSString *)widgetId
                       resolve:(RCTPromiseResolveBlock)resolve
                        reject:(RCTPromiseRejectBlock)reject
{
  NSString *json = [self.module getWidgetServerUpdate:widgetId];
  resolve(json);
}

- (void)setWidgetServerCredentials:(JS::NativeVoltra::WidgetServerCredentials &)credentials
                           resolve:(RCTPromiseResolveBlock)resolve
                            reject:(RCTPromiseRejectBlock)reject
{
  [self.module setWidgetServerCredentials:credentials.token() headers:(NSDictionary *)credentials.headers()];
  resolve(nil);
}

- (void)clearWidgetServerCredentials:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  [self.module clearWidgetServerCredentials];
  resolve(nil);
}

- (void)invalidate
{
  if (_invalidated) {
    return;
  }

  _invalidated = YES;
  [[NSNotificationCenter defaultCenter] removeObserver:self];
  [_module stopMonitoring];
  _module = nil;
}

@end

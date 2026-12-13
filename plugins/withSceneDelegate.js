// withSceneDelegate.js
// iOS 27 refuses to launch apps built with the iOS 27 SDK that still use the
// old app-delegate-only lifecycle (App Review crash, build 39, 2026-11-23:
// UIApplicationEvaluateRuntimeIssueForNoSceneLifecycleAdoption). This plugin
// re-applies the scene setup on every `expo prebuild`: a scene manifest in
// Info.plist and a SceneDelegate in AppDelegate.swift that starts React Native.
const { withInfoPlist, withAppDelegate } = require('expo/config-plugins');

const START_BLOCK = `#if os(iOS) || os(tvOS)
    window = UIWindow(frame: UIScreen.main.bounds)
    factory.startReactNative(
      withModuleName: "main",
      in: window,
      launchOptions: launchOptions)
#endif
`;

const START_REPLACEMENT = `    // The window and React Native start in SceneDelegate. iOS 27 refuses to
    // launch apps built with the iOS 27 SDK that skip the scene lifecycle.
`;

const SCENE_DELEGATE = "// Scene lifecycle (required from iOS 27). Creates the window, starts React\n// Native with any launch URL, and forwards links and app state changes to the\n// AppDelegate so Expo modules and RCTLinkingManager behave as before.\nclass SceneDelegate: UIResponder, UIWindowSceneDelegate {\n  var window: UIWindow?\n\n  private var appDelegate: AppDelegate? {\n    UIApplication.shared.delegate as? AppDelegate\n  }\n\n  func scene(\n    _ scene: UIScene,\n    willConnectTo session: UISceneSession,\n    options connectionOptions: UIScene.ConnectionOptions\n  ) {\n    guard let windowScene = scene as? UIWindowScene, let appDelegate = appDelegate else { return }\n\n    var launchOptions: [UIApplication.LaunchOptionsKey: Any] = [:]\n    if let url = connectionOptions.urlContexts.first?.url {\n      launchOptions[.url] = url\n    }\n    if let activity = connectionOptions.userActivities.first {\n      launchOptions[.userActivityDictionary] = [\n        \"UIApplicationLaunchOptionsUserActivityKey\": activity,\n        \"UIApplicationLaunchOptionsUserActivityTypeKey\": activity.activityType,\n      ]\n    }\n\n    let window = UIWindow(windowScene: windowScene)\n    // Same green as the launch screen, so nothing white shows before the JS\n    // splash draws.\n    window.backgroundColor = UIColor(named: \"SplashScreenBackground\")\n    self.window = window\n    appDelegate.window = window\n    appDelegate.reactNativeFactory?.startReactNative(\n      withModuleName: \"main\",\n      in: window,\n      launchOptions: launchOptions)\n  }\n\n  func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {\n    guard let url = URLContexts.first?.url else { return }\n    _ = appDelegate?.application(UIApplication.shared, open: url, options: [:])\n  }\n\n  func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {\n    _ = appDelegate?.application(UIApplication.shared, continue: userActivity, restorationHandler: { _ in })\n  }\n\n  func sceneDidBecomeActive(_ scene: UIScene) {\n    appDelegate?.applicationDidBecomeActive(UIApplication.shared)\n  }\n\n  func sceneWillResignActive(_ scene: UIScene) {\n    appDelegate?.applicationWillResignActive(UIApplication.shared)\n  }\n\n  func sceneWillEnterForeground(_ scene: UIScene) {\n    appDelegate?.applicationWillEnterForeground(UIApplication.shared)\n  }\n\n  func sceneDidEnterBackground(_ scene: UIScene) {\n    appDelegate?.applicationDidEnterBackground(UIApplication.shared)\n  }\n}\n\n";

// React Native paints its root view white until the first JS frame: a white
// flash between the green launch screen and the green splash (2026-12-13).
const ROOT_VIEW_GREEN = `
  // React Native paints its root view white until the first JS frame, which
  // showed as a white flash between the green launch screen and the green
  // splash. Paint it the launch screen's green instead.
  override func customize(_ rootView: UIView) {
    super.customize(rootView)
    rootView.backgroundColor = UIColor(named: "SplashScreenBackground")
  }
`;

module.exports = function withSceneDelegate(config) {
  config = withInfoPlist(config, (c) => {
    // The launch screen as a plain color, not the storyboard: iOS showed
    // the storyboard as nothing at all, so the app opened on ~0.7s of black
    // before the green splash (TestFlight build 51, 2026-12-13).
    delete c.modResults.UILaunchStoryboardName;
    c.modResults.UILaunchScreen = { UIColorName: 'SplashScreenBackground' };
    c.modResults.UIApplicationSceneManifest = {
      UIApplicationSupportsMultipleScenes: false,
      UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: [
          {
            UISceneConfigurationName: 'Default Configuration',
            UISceneDelegateClassName: '$(PRODUCT_MODULE_NAME).SceneDelegate',
          },
        ],
      },
    };
    return c;
  });
  return withAppDelegate(config, (c) => {
    let src = c.modResults.contents;
    if (src.includes('class SceneDelegate')) return c;
    if (!src.includes(START_BLOCK) || !src.includes('class ReactNativeDelegate:')) {
      throw new Error('withSceneDelegate: AppDelegate.swift template changed, update the plugin.');
    }
    src = src.replace(START_BLOCK, START_REPLACEMENT);
    src = src.replace('class ReactNativeDelegate:', SCENE_DELEGATE + 'class ReactNativeDelegate:');
    src = src.replace(
      '  // Extension point for config-plugins\n',
      '  // Extension point for config-plugins\n' + ROOT_VIEW_GREEN
    );
    c.modResults.contents = src;
    return c;
  });
};

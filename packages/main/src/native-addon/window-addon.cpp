#include <napi.h>
#include <algorithm>
#include <cstring>
#include <iostream>
#include <string>
#include <vector>

#import <Cocoa/Cocoa.h>
#import <CoreFoundation/CoreFoundation.h>
#import <CoreGraphics/CoreGraphics.h>
#import <Foundation/Foundation.h>

#define LOG_ERROR(msg) \
    do { \
        std::cerr << "Error: " << msg << " (line: " << __LINE__ << ")" << std::endl; \
    } while (0)

struct WindowInfo {
    AXUIElementRef window;
    pid_t pid;
    bool isExtension;
    int width;
    int height;
};

struct MonitorInfo {
    CGDirectDisplayID id;
    CGRect bounds;
    bool isPrimary;
};

class WindowManager : public Napi::ObjectWrap<WindowManager> {
public:
    static Napi::Object Init(Napi::Env env, Napi::Object exports) {
        Napi::Function func = DefineClass(env, "WindowManager", {
            InstanceMethod("arrangeWindows", &WindowManager::ArrangeWindows),
            InstanceMethod("sendMouseEvent", &WindowManager::SendMouseEvent),
            InstanceMethod("sendMouseEventWithPopupMatching", &WindowManager::SendMouseEventWithPopupMatching),
            InstanceMethod("sendKeyboardEvent", &WindowManager::SendKeyboardEvent),
            InstanceMethod("sendWheelEvent", &WindowManager::SendWheelEvent),
            InstanceMethod("getWindowBounds", &WindowManager::GetWindowBounds),
            InstanceMethod("getAllWindows", &WindowManager::GetAllWindows),
            InstanceMethod("getMonitors", &WindowManager::GetMonitorsJS),
            InstanceMethod("isProcessWindowActive", &WindowManager::IsProcessWindowActive)
        });

        Napi::FunctionReference* constructor = new Napi::FunctionReference();
        *constructor = Napi::Persistent(func);
        env.SetInstanceData(constructor);

        exports.Set("WindowManager", func);
        return exports;
    }

    explicit WindowManager(const Napi::CallbackInfo& info) : Napi::ObjectWrap<WindowManager>(info) {}

private:
    bool IsBrowserMainTitle(const char* buffer) {
        if (!buffer || strlen(buffer) == 0) return false;
        return strstr(buffer, "Google Chrome") != nullptr ||
               strstr(buffer, "Chromium") != nullptr;
    }

    bool IsExtensionWindow(AXUIElementRef window) {
        CFStringRef titleRef = nullptr;
        if (AXUIElementCopyAttributeValue(window, kAXTitleAttribute, (CFTypeRef*)&titleRef) == kAXErrorSuccess && titleRef) {
            char buffer[512] = {0};
            CFStringGetCString(titleRef, buffer, sizeof(buffer), kCFStringEncodingUTF8);
            CFRelease(titleRef);
            if (!IsBrowserMainTitle(buffer) && strlen(buffer) > 0) {
                return true;
            }
        }

        CFStringRef roleRef = nullptr;
        if (AXUIElementCopyAttributeValue(window, kAXRoleAttribute, (CFTypeRef*)&roleRef) == kAXErrorSuccess && roleRef) {
            char buffer[256] = {0};
            CFStringGetCString(roleRef, buffer, sizeof(buffer), kCFStringEncodingUTF8);
            CFRelease(roleRef);
            if (strcmp(buffer, "AXWindow") == 0) {
                CFStringRef subroleRef = nullptr;
                if (AXUIElementCopyAttributeValue(window, kAXSubroleAttribute, (CFTypeRef*)&subroleRef) == kAXErrorSuccess && subroleRef) {
                    char subroleBuffer[256] = {0};
                    CFStringGetCString(subroleRef, subroleBuffer, sizeof(subroleBuffer), kCFStringEncodingUTF8);
                    CFRelease(subroleRef);
                    return strcmp(subroleBuffer, "AXStandardWindow") != 0;
                }
            }
        }
        return false;
    }

    bool IsMainWindow(AXUIElementRef window) {
        CFStringRef subroleRef = nullptr;
        bool isStandard = true;
        if (AXUIElementCopyAttributeValue(window, kAXSubroleAttribute, (CFTypeRef*)&subroleRef) == kAXErrorSuccess && subroleRef) {
            char subroleBuffer[256] = {0};
            CFStringGetCString(subroleRef, subroleBuffer, sizeof(subroleBuffer), kCFStringEncodingUTF8);
            CFRelease(subroleRef);
            isStandard = (strcmp(subroleBuffer, "AXStandardWindow") == 0);
        }
        return isStandard && !IsExtensionWindow(window);
    }

    void BringWindowToFront(AXUIElementRef window) {
        pid_t windowPid = 0;
        if (AXUIElementGetPid(window, &windowPid) == kAXErrorSuccess) {
            @autoreleasepool {
                NSRunningApplication* app = [NSRunningApplication runningApplicationWithProcessIdentifier:windowPid];
                if (app) {
                    [app activateWithOptions:NSApplicationActivateIgnoringOtherApps];
                }
            }
        }
        AXUIElementPerformAction(window, kAXRaiseAction);
    }

    std::vector<WindowInfo> GetWindowsForPid(pid_t pid) {
        std::vector<WindowInfo> windows;
        AXUIElementRef app = AXUIElementCreateApplication(pid);
        if (!app) {
            LOG_ERROR("Failed to create AX UI Element for application");
            return windows;
        }

        CFArrayRef windowArray = nullptr;
        if (AXUIElementCopyAttributeValue(app, kAXWindowsAttribute, (CFTypeRef*)&windowArray) == kAXErrorSuccess && windowArray) {
            CFIndex count = CFArrayGetCount(windowArray);
            for (CFIndex i = 0; i < count; i++) {
                AXUIElementRef window = (AXUIElementRef)CFArrayGetValueAtIndex(windowArray, i);
                CFBooleanRef isMinimizedRef = nullptr;
                bool isVisible = true;
                if (AXUIElementCopyAttributeValue(window, kAXMinimizedAttribute, (CFTypeRef*)&isMinimizedRef) == kAXErrorSuccess && isMinimizedRef) {
                    isVisible = !CFBooleanGetValue(isMinimizedRef);
                    CFRelease(isMinimizedRef);
                }

                if (isVisible) {
                    CGSize size = {0, 0};
                    AXValueRef sizeRef = nullptr;
                    if (AXUIElementCopyAttributeValue(window, kAXSizeAttribute, (CFTypeRef*)&sizeRef) == kAXErrorSuccess && sizeRef) {
                        AXValueGetValue(sizeRef, (AXValueType)kAXValueCGSizeType, &size);
                        CFRelease(sizeRef);

                        bool isExtension = IsExtensionWindow(window);
                        bool isMain = IsMainWindow(window);
                        if (isMain || isExtension) {
                            WindowInfo info;
                            info.window = (AXUIElementRef)CFRetain(window);
                            info.pid = pid;
                            info.isExtension = isExtension;
                            info.width = static_cast<int>(size.width);
                            info.height = static_cast<int>(size.height);
                            windows.push_back(info);
                        }
                    }
                }
            }
            CFRelease(windowArray);
        }
        CFRelease(app);
        return windows;
    }

    bool ArrangeWindow(pid_t pid, float x, float y, float width, float height, bool preserveSize = false) {
        auto windows = GetWindowsForPid(pid);
        if (windows.empty()) {
            LOG_ERROR("No windows found for process");
            return false;
        }

        WindowInfo* mainWindow = nullptr;
        std::vector<WindowInfo*> extensionWindows;
        for (auto& window : windows) {
            if (!window.isExtension && !mainWindow) {
                mainWindow = &window;
            } else if (window.isExtension) {
                extensionWindows.push_back(&window);
            }
        }

        if (!mainWindow) {
            mainWindow = &windows[0];
        }

        CGPoint position = CGPointMake(x, y);
        AXValueRef positionRef = AXValueCreate((AXValueType)kAXValueCGPointType, &position);
        if (positionRef) {
            AXUIElementSetAttributeValue(mainWindow->window, kAXPositionAttribute, positionRef);
            CFRelease(positionRef);
        }

        if (!preserveSize && width > 0 && height > 0) {
            CGSize size = CGSizeMake(width, height);
            AXValueRef sizeRef = AXValueCreate((AXValueType)kAXValueCGSizeType, &size);
            if (sizeRef) {
                AXUIElementSetAttributeValue(mainWindow->window, kAXSizeAttribute, sizeRef);
                CFRelease(sizeRef);
            }
        }

        BringWindowToFront(mainWindow->window);

        for (auto extWindow : extensionWindows) {
            CGPoint extPosition = CGPointMake(x + width - extWindow->width - 10, y);
            AXValueRef extPositionRef = AXValueCreate((AXValueType)kAXValueCGPointType, &extPosition);
            if (extPositionRef) {
                AXUIElementSetAttributeValue(extWindow->window, kAXPositionAttribute, extPositionRef);
                CFRelease(extPositionRef);
            }
            BringWindowToFront(extWindow->window);
        }

        for (auto& window : windows) {
            if (window.window) CFRelease(window.window);
        }
        return true;
    }

    std::vector<MonitorInfo> GetMonitors() {
        std::vector<MonitorInfo> monitors;
        uint32_t displayCount = 0;
        CGDirectDisplayID displays[32];
        if (CGGetActiveDisplayList(32, displays, &displayCount) == kCGErrorSuccess) {
            CGDirectDisplayID mainDisplay = CGMainDisplayID();
            for (uint32_t i = 0; i < displayCount; i++) {
                MonitorInfo info;
                info.id = displays[i];
                info.bounds = CGDisplayBounds(displays[i]);
                info.isPrimary = (displays[i] == mainDisplay);
                monitors.push_back(info);
            }
            std::sort(monitors.begin(), monitors.end(), [](const MonitorInfo& a, const MonitorInfo& b) {
                return a.isPrimary > b.isPrimary;
            });
        }
        return monitors;
    }

    Napi::Value GetMonitorsJS(const Napi::CallbackInfo& info) {
        Napi::Env env = info.Env();
        Napi::Array result = Napi::Array::New(env);
        auto monitors = GetMonitors();
        for (size_t i = 0; i < monitors.size(); i++) {
            Napi::Object monitorObj = Napi::Object::New(env);
            monitorObj.Set("x", Napi::Number::New(env, monitors[i].bounds.origin.x));
            monitorObj.Set("y", Napi::Number::New(env, monitors[i].bounds.origin.y));
            monitorObj.Set("width", Napi::Number::New(env, monitors[i].bounds.size.width));
            monitorObj.Set("height", Napi::Number::New(env, monitors[i].bounds.size.height));
            monitorObj.Set("isPrimary", Napi::Boolean::New(env, monitors[i].isPrimary));
            monitorObj.Set("index", Napi::Number::New(env, i));
            result[i] = monitorObj;
        }
        return result;
    }

    Napi::Value ArrangeWindows(const Napi::CallbackInfo& info) {
        Napi::Env env = info.Env();
        if (info.Length() < 5) {
            Napi::TypeError::New(env, "Wrong number of arguments").ThrowAsJavaScriptException();
            return env.Null();
        }

        int mainPid = info[0].As<Napi::Number>().Int32Value();
        Napi::Array childPidsArray = info[1].As<Napi::Array>();
        int columns = std::max(1, info[2].As<Napi::Number>().Int32Value());
        Napi::Object size = info[3].As<Napi::Object>();
        int spacing = std::max(0, info[4].As<Napi::Number>().Int32Value());

        int monitorIndex = 0;
        if (info.Length() >= 6 && info[5].IsNumber()) {
            monitorIndex = info[5].As<Napi::Number>().Int32Value();
        }

        int width = size.Get("width").As<Napi::Number>().Int32Value();
        int height = size.Get("height").As<Napi::Number>().Int32Value();

        std::vector<int> childPids;
        for (uint32_t i = 0; i < childPidsArray.Length(); i++) {
            childPids.push_back(childPidsArray.Get(i).As<Napi::Number>().Int32Value());
        }

        auto monitors = GetMonitors();
        if (monitors.empty()) {
            return Napi::Boolean::New(env, false);
        }
        if (monitorIndex < 0 || monitorIndex >= static_cast<int>(monitors.size())) {
            monitorIndex = 0;
        }

        const auto& monitor = monitors[monitorIndex];
        float screenWidth = monitor.bounds.size.width;
        float screenHeight = monitor.bounds.size.height - 28.0f; // leave macOS menu bar height
        float screenX = monitor.bounds.origin.x;
        float screenY = monitor.bounds.origin.y + 28.0f;

        int totalWindows = static_cast<int>(childPids.size()) + 1;
        int rows = (totalWindows + columns - 1) / columns;

        float availableWidth = screenWidth - (spacing * (columns + 1));
        float availableHeight = screenHeight - (spacing * (rows + 1));
        float effectiveWidth = width > 0 ? static_cast<float>(width) : availableWidth / columns;
        float effectiveHeight = height > 0 ? static_cast<float>(height) : availableHeight / rows;

        ArrangeWindow(mainPid, screenX + spacing, screenY + spacing, effectiveWidth, effectiveHeight);
        for (size_t i = 0; i < childPids.size(); i++) {
            int row = static_cast<int>(i + 1) / columns;
            int col = static_cast<int>(i + 1) % columns;
            float x = screenX + (col * effectiveWidth) + (spacing * (col + 1));
            float y = screenY + (row * effectiveHeight) + (spacing * (row + 1));
            ArrangeWindow(childPids[i], x, y, effectiveWidth, effectiveHeight);
        }

        return Napi::Boolean::New(env, true);
    }

    Napi::Value GetWindowBounds(const Napi::CallbackInfo& info) {
        Napi::Env env = info.Env();
        if (info.Length() < 1) {
            Napi::TypeError::New(env, "Wrong number of arguments").ThrowAsJavaScriptException();
            return env.Null();
        }

        int pid = info[0].As<Napi::Number>().Int32Value();
        Napi::Object result = Napi::Object::New(env);
        auto windows = GetWindowsForPid(pid);
        if (!windows.empty()) {
            WindowInfo* mainWindow = &windows[0];
            for (auto& win : windows) {
                if (!win.isExtension) {
                    mainWindow = &win;
                    break;
                }
            }
            CGPoint position;
            CGSize size;
            AXValueRef posRef = nullptr, sizeRef = nullptr;
            if (AXUIElementCopyAttributeValue(mainWindow->window, kAXPositionAttribute, (CFTypeRef*)&posRef) == kAXErrorSuccess && posRef) {
                AXValueGetValue(posRef, (AXValueType)kAXValueCGPointType, &position);
                CFRelease(posRef);
                if (AXUIElementCopyAttributeValue(mainWindow->window, kAXSizeAttribute, (CFTypeRef*)&sizeRef) == kAXErrorSuccess && sizeRef) {
                    AXValueGetValue(sizeRef, (AXValueType)kAXValueCGSizeType, &size);
                    CFRelease(sizeRef);
                    result.Set("x", Napi::Number::New(env, position.x));
                    result.Set("y", Napi::Number::New(env, position.y));
                    result.Set("width", Napi::Number::New(env, size.width));
                    result.Set("height", Napi::Number::New(env, size.height));
                    result.Set("success", Napi::Boolean::New(env, true));
                }
            }
            for (auto& win : windows) {
                if (win.window) CFRelease(win.window);
            }
        }

        if (!result.Has("success")) {
            result.Set("success", Napi::Boolean::New(env, false));
        }
        return result;
    }

    Napi::Value GetAllWindows(const Napi::CallbackInfo& info) {
        Napi::Env env = info.Env();
        if (info.Length() < 1) {
            Napi::TypeError::New(env, "Wrong number of arguments: expected pid").ThrowAsJavaScriptException();
            return Napi::Array::New(env);
        }

        int pid = info[0].As<Napi::Number>().Int32Value();
        Napi::Array result = Napi::Array::New(env);
        auto windows = GetWindowsForPid(pid);
        uint32_t index = 0;

        for (auto& win : windows) {
            CGPoint position;
            CGSize size;
            AXValueRef posRef = nullptr, sizeRef = nullptr;
            if (AXUIElementCopyAttributeValue(win.window, kAXPositionAttribute, (CFTypeRef*)&posRef) == kAXErrorSuccess && posRef) {
                AXValueGetValue(posRef, (AXValueType)kAXValueCGPointType, &position);
                CFRelease(posRef);
                if (AXUIElementCopyAttributeValue(win.window, kAXSizeAttribute, (CFTypeRef*)&sizeRef) == kAXErrorSuccess && sizeRef) {
                    AXValueGetValue(sizeRef, (AXValueType)kAXValueCGSizeType, &size);
                    CFRelease(sizeRef);

                    Napi::Object windowObj = Napi::Object::New(env);
                    CFStringRef titleRef = nullptr;
                    char title[512] = {0};
                    if (AXUIElementCopyAttributeValue(win.window, kAXTitleAttribute, (CFTypeRef*)&titleRef) == kAXErrorSuccess && titleRef) {
                        CFStringGetCString(titleRef, title, sizeof(title), kCFStringEncodingUTF8);
                        CFRelease(titleRef);
                    }
                    windowObj.Set("x", Napi::Number::New(env, position.x));
                    windowObj.Set("y", Napi::Number::New(env, position.y));
                    windowObj.Set("width", Napi::Number::New(env, size.width));
                    windowObj.Set("height", Napi::Number::New(env, size.height));
                    windowObj.Set("isExtension", Napi::Boolean::New(env, win.isExtension));
                    windowObj.Set("title", Napi::String::New(env, title));
                    result[index++] = windowObj;
                }
            }
            if (win.window) CFRelease(win.window);
        }
        return result;
    }

    Napi::Value SendMouseEvent(const Napi::CallbackInfo& info) {
        Napi::Env env = info.Env();
        if (info.Length() < 4) return Napi::Boolean::New(env, false);

        int pid = info[0].As<Napi::Number>().Int32Value();
        int x = info[1].As<Napi::Number>().Int32Value();
        int y = info[2].As<Napi::Number>().Int32Value();
        std::string eventType = info[3].As<Napi::String>().Utf8Value();

        CGPoint point = CGPointMake(x, y);
        CGEventType cgEventType;
        CGMouseButton button = kCGMouseButtonLeft;
        if (eventType == "mousemove") cgEventType = kCGEventMouseMoved;
        else if (eventType == "mousedown") cgEventType = kCGEventLeftMouseDown;
        else if (eventType == "mouseup") cgEventType = kCGEventLeftMouseUp;
        else if (eventType == "rightdown") { cgEventType = kCGEventRightMouseDown; button = kCGMouseButtonRight; }
        else if (eventType == "rightup") { cgEventType = kCGEventRightMouseUp; button = kCGMouseButtonRight; }
        else return Napi::Boolean::New(env, false);

        CGEventRef event = CGEventCreateMouseEvent(NULL, cgEventType, point, button);
        if (event) {
            if (eventType == "mousemove") CGEventPost(kCGHIDEventTap, event);
            else CGEventPostToPid(pid, event);
            CFRelease(event);
        }
        return Napi::Boolean::New(env, true);
    }

    Napi::Value SendKeyboardEvent(const Napi::CallbackInfo& info) {
        Napi::Env env = info.Env();
        if (info.Length() < 3) return Napi::Boolean::New(env, false);

        int pid = info[0].As<Napi::Number>().Int32Value();
        int keyCode = info[1].As<Napi::Number>().Int32Value();
        std::string eventType = info[2].As<Napi::String>().Utf8Value();

        CGEventRef event = CGEventCreateKeyboardEvent(NULL, (CGKeyCode)keyCode, eventType == "keydown");
        if (event) {
            CGEventPostToPid(pid, event);
            CFRelease(event);
        }
        return Napi::Boolean::New(env, true);
    }

    Napi::Value SendWheelEvent(const Napi::CallbackInfo& info) {
        Napi::Env env = info.Env();
        if (info.Length() < 3) return Napi::Boolean::New(env, false);

        int pid = info[0].As<Napi::Number>().Int32Value();
        int deltaX = info[1].As<Napi::Number>().Int32Value();
        int deltaY = info[2].As<Napi::Number>().Int32Value();

        CGEventRef event = CGEventCreateScrollWheelEvent(NULL, kCGScrollEventUnitPixel, 2, deltaY, deltaX);
        if (event) {
            CGEventPostToPid(pid, event);
            CFRelease(event);
        }
        return Napi::Boolean::New(env, true);
    }

    Napi::Value IsProcessWindowActive(const Napi::CallbackInfo& info) {
        Napi::Env env = info.Env();
        if (info.Length() < 1) return Napi::Boolean::New(env, false);
        int pid = info[0].As<Napi::Number>().Int32Value();
        @autoreleasepool {
            NSRunningApplication* frontApp = [[NSWorkspace sharedWorkspace] frontmostApplication];
            return Napi::Boolean::New(env, frontApp && [frontApp processIdentifier] == pid);
        }
    }

    Napi::Value SendMouseEventWithPopupMatching(const Napi::CallbackInfo& info) {
        Napi::Env env = info.Env();
        return Napi::Boolean::New(env, false);
    }
};

Napi::Object Init(Napi::Env env, Napi::Object exports) {
    return WindowManager::Init(env, exports);
}

NODE_API_MODULE(window_addon, Init)

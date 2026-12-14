#pragma once
#include <memory>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IContext.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IContextDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IJsObject.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ILayout.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/ILayoutDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsRegistry.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPropsRegistryBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IViewManager.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImage.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageLoadListener.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageLoadRequest.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageView.h>

#include "../player/PlayerDraw.h"
namespace astrahome {
using namespace apmf::iface::com::amazon::kepler::uitoolkit::react;
using SplashImage = apmf::iface::com::amazon::kepler::uitoolkit::view::IImage;
// The launch picture, drawn exactly as the system splash draws its PNG: the
// whole 1920 x 1080 frame scaled to the view from the top-left corner, no
// tint and no letterbox, so the swap from the system splash cannot be seen.
// The caption sits in the dark band under the motto, which is part of the
// picture and never drawn here.
struct SplashState {
  Ptr<IView> root;
  Ptr<IImageView> image;
  player::TextSlot shade, caption;  // shade: a dark copy under the caption
  Ptr<IImageLoadListener> listener;
  Ptr<IImageLoadRequest> request;
  // Only the current request may call back into this view on the UI thread.
  std::shared_ptr<int> loadToken;
  std::string source, captionText;
  bool shown{true}, imageShown{false}, released{false};
  float captionAlpha{0};
  player::PlayerAnim fade, captionFade;
  player::LifecycleHook hook;
  Size size{0, 0};
};
struct AstraSplashViewManager
    : apmf::ApmfBase<AstraSplashViewManager, IViewManager, IPropsDelegate,
                     ILayoutDelegate, IContextDelegate> {
  AstraSplashViewManager(View<IViewModule>, View<IGraphicsModule>);
  Ptr<IView> makeView();
  Ptr<IPropsRegistry> registerProps(View<IPropsRegistryBuilder>);
  void updateProps(View<IView>, View<IJsObject>);
  void updateLayout(View<IView>, View<ILayout>);
  void updateContext(View<IContext>);

  void onImageLoaded(IView* key, std::string const& url, View<SplashImage>);

 private:
  void layout(SplashState&);
  void load(SplashState&);
  void freeImage(SplashState&);
  void hide(SplashState&);
  void showCaption(SplashState&);
  void emit(SplashState&, char const* event);
  Ptr<IViewModule> vm_;
  Ptr<IContext> context_;
  Ptr<IGraphicsModule> graphics_;
  player::Painter painter_;
  player::ViewStates<SplashState> states_;
};
}  // namespace astrahome

#include "AstraSplashViewManager.h"

#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IEventEmitter.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IFrame.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IJsObjectBuilder.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/react/IPayloadDelegate.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/Fit.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageLoader.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/IImageView3.h>
#include <apmf/iface/com/amazon/kepler/uitoolkit/view/ImageLoadError.h>

namespace astrahome {
using namespace player;
namespace {
// The picture's own layout, on the 960 x 540 dp canvas it is drawn to: the
// motto's letters end at y 385 and the horizon's glow starts brightening at
// about 405, so the caption's line box starts at 389.
constexpr float kCaptionTop = 389, kCaptionFont = 12;
constexpr int kFadeMs = 400, kCaptionMs = 300;
Color const kCaption{0.95f, 0.91f, 0.82f, 0.94f};  // warm white, like the motto
Color const kShade{0, 0, 0, 0.7f};

struct SplashListener : apmf::ApmfBase<SplashListener, IImageLoadListener> {
  SplashListener(AstraSplashViewManager* manager, IView* key, std::string url,
                 std::weak_ptr<int> token)
      : manager_(manager), key_(key), url_(std::move(url)), token_(token) {}
  void onStart(View<IImageLoadRequest>) {}
  void onProgress(View<IImageLoadRequest>, float) {}
  void onSuccess(View<IImageLoadRequest>, View<SplashImage> image) {
    if (!token_.expired()) manager_->onImageLoaded(key_, url_, image);
  }
  // A missing picture leaves the system splash showing until JS hides it.
  void onFailure(View<IImageLoadRequest>, ImageLoadError const&) {}
  void onCanceled(View<IImageLoadRequest>) {}
  void onPrefetchComplete(View<IImageLoadRequest>) {}

  AstraSplashViewManager* manager_;
  IView* key_;
  std::string url_;
  std::weak_ptr<int> token_;
};

struct EmptyPayload : apmf::ApmfBase<EmptyPayload, IPayloadDelegate> {
  Ptr<IJsObject> getPayload(View<IJsObjectBuilder> builder) {
    return builder->build();
  }
};
}  // namespace

AstraSplashViewManager::AstraSplashViewManager(View<IViewModule> vm,
                                               View<IGraphicsModule> gm)
    : vm_(vm), graphics_(gm), painter_(gm), states_(1) {}
void AstraSplashViewManager::updateContext(View<IContext> c) { context_ = c; }

Ptr<IView> AstraSplashViewManager::makeView() {
  auto s = std::make_unique<SplashState>();
  s->root = vm_->makeView();
  s->image = vm_->makeImageView();
  // Scaled to the view as the system splash scales its frame: no crop, no
  // letterbox. The view is 16:9 on every TV, so nothing is distorted.
  s->image->setFit(Fit::STRETCH);
  show(s->image, false);
  makeInert(vm_, {s->root, s->image});
  s->root->addChild(s->image);
  s->shade.create(vm_, painter_);
  s->caption.create(vm_, painter_);
  s->root->addChild(s->shade.view());
  s->root->addChild(s->caption.view());
  auto key = s->root.get();
  // Unmounted: let go of the picture at once; it is ~8 MB decoded.
  s->hook.attach(
      s->root,
      [this, key] {
        states_.unpark(key);
        if (auto* st = states_.find(key)) {
          if (st->shown && st->released) load(*st);
        }
      },
      [this, key] {
        if (auto* st = states_.find(key)) {
          st->fade.stop();
          st->captionFade.stop();
          freeImage(*st);
        }
        states_.park(key);
      });
  auto root = s->root;
  states_.add(key, std::move(s));
  return root;
}

Ptr<IPropsRegistry> AstraSplashViewManager::registerProps(
    View<IPropsRegistryBuilder> b) {
  b->stringPropWithDefault("source", "");
  b->stringPropWithDefault("caption", "");
  b->boolPropWithDefault("shown", true);
  return b->build();
}

void AstraSplashViewManager::updateProps(View<IView> v, View<IJsObject> p) {
  auto s = states_.find(v.get());
  if (!s) return;
  for (auto const& k : p->getAllKeys()) {
    bool nil = p->isNull(k) || p->isUndefined(k);
    if (k == "source") {
      auto x = nil ? std::string() : std::string(p->getString(k));
      if (x != s->source) {
        s->source = x;
        if (s->shown) load(*s);
      }
    } else if (k == "caption") {
      auto x = nil ? std::string() : std::string(p->getString(k));
      if (x != s->captionText) {
        s->captionText = x;
        showCaption(*s);
      }
    } else if (k == "shown") {
      bool x = nil || p->getBool(k);
      if (x == s->shown) continue;
      s->shown = x;
      if (x) {
        s->fade.stop();
        s->root->setOpacity(1);
        if (s->released) load(*s);
      } else {
        hide(*s);
      }
    }
  }
}

void AstraSplashViewManager::updateLayout(View<IView> v, View<ILayout> l) {
  auto size = l->getContentFrame()->getSize();
  v->setSize(size);
  auto s = states_.find(v.get());
  if (!s) return;
  s->size = size;
  layout(*s);
}

void AstraSplashViewManager::layout(SplashState& s) {
  if (s.size.width <= 0 || s.size.height <= 0) return;
  s.image->setOffset({0, 0});
  s.image->setSize(s.size);
  float const k = s.size.width / 960.f;
  // The picture stretches with the view, so the band does too.
  float const y = kCaptionTop * s.size.height / 540.f;
  // Only over the picture: the system splash below may sit differently.
  bool const visible = s.imageShown && !s.captionText.empty();
  if (!visible) {
    s.shade.hide();
    s.caption.hide();
    return;
  }
  s.shade.place(painter_,
                {s.captionText, kCaptionFont * k, kShade, Weight::Medium, 1,
                 Align::Center},
                0, y + k, s.size.width);
  s.caption.place(painter_,
                  {s.captionText, kCaptionFont * k, kCaption, Weight::Medium, 1,
                   Align::Center},
                  0, y, s.size.width);
  s.shade.setOpacity(s.captionAlpha);
  s.caption.setOpacity(s.captionAlpha);
}

void AstraSplashViewManager::showCaption(SplashState& s) {
  s.captionFade.stop();
  s.captionAlpha = 0;
  layout(s);
  if (s.captionText.empty() || !s.imageShown) return;
  auto key = s.root.get();
  s.captionFade.run(vm_, 0, 1, kCaptionMs, false, [this, key](float a) {
    if (auto* st = states_.find(key)) {
      st->captionAlpha = a;
      st->shade.setOpacity(a);
      st->caption.setOpacity(a);
    }
  });
}

void AstraSplashViewManager::load(SplashState& s) {
  freeImage(s);
  if (s.source.empty()) return;
  s.released = false;
  s.loadToken = std::make_shared<int>(0);
  s.listener = Ptr<SplashListener>::Make(this, s.root.get(), s.source,
                                          s.loadToken);
  s.request = vm_->makeImageLoader()->load(s.source, s.listener, nullptr);
}

void AstraSplashViewManager::freeImage(SplashState& s) {
  s.loadToken.reset();
  if (s.request) s.request->tryCancel();
  s.request = nullptr;
  s.listener = nullptr;
  if (auto clearable = s.image.TryQueryInterface<IImageView3>())
    clearable->clearImage();
  show(s.image, false);
  s.imageShown = false;
  s.released = true;
  layout(s);
}

void AstraSplashViewManager::onImageLoaded(IView* key, std::string const& url,
                                           View<SplashImage> image) {
  auto s = states_.find(key);
  // A late answer for a picture the view no longer wants is dropped.
  if (!s || states_.isParked(key) || url != s->source || !s->shown) return;
  s->image->setImage(image);
  show(s->image, true);
  s->imageShown = true;
  s->request = nullptr;
  showCaption(*s);
  emit(*s, "onShown");
}

void AstraSplashViewManager::hide(SplashState& s) {
  // A fast boot can finish before the decode. Cancel it immediately and
  // skip scheduling 400 ms of opacity updates on an empty layer.
  if (!s.imageShown) {
    freeImage(s);
    emit(s, "onHidden");
    return;
  }
  auto key = s.root.get();
  s.fade.run(
      vm_, 1, 0, kFadeMs, false,
      [this, key](float a) {
        if (auto* st = states_.find(key)) st->root->setOpacity(a);
      },
      [this, key] {
        auto* st = states_.find(key);
        if (!st) return;
        st->captionFade.stop();
        freeImage(*st);
        emit(*st, "onHidden");
      });
}

void AstraSplashViewManager::emit(SplashState& s, char const* event) {
  if (!context_) return;
  auto const emitter = context_->getEventEmitter();
  if (!emitter) return;
  emitter->emitWithPayload(s.root, event, Ptr<EmptyPayload>::Make());
}
}  // namespace astrahome

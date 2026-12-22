#pragma once

#include <cstdint>

namespace astrahome {

// Request IDs are allocated by the manager so a recycled view address or
// another request for the same URL cannot accept an old callback.
struct CardLoads {
  std::uint64_t poster{0};
  std::uint64_t fill{0};
  bool provisional{false};

  bool accepts(std::uint64_t id) const {
    return id && (id == poster || id == fill);
  }

  // Use the decoded poster behind itself until the small blur image arrives.
  // A failed blur request must not uncover the edges of a contained poster.
  bool useAsBacking(std::uint64_t id, bool contained, bool shown) {
    if (!contained || !accepts(id)) return false;
    if (id == fill) {
      provisional = false;
      return true;
    }
    if (shown) return false;
    provisional = true;
    return true;
  }
};

}  // namespace astrahome

#include "../kepler/card/CardLoads.h"
#include <cassert>

int main() {
  astrahome::CardLoads loads{1, 2};
  assert(!loads.accepts(0));
  assert(!loads.useAsBacking(1, false, false));
  assert(loads.useAsBacking(1, true, false));
  assert(loads.provisional);
  // Failure leaves the provisional fill intact. A later success replaces it.
  assert(loads.useAsBacking(2, true, true));
  assert(!loads.provisional);
  assert(!loads.useAsBacking(1, true, true));

  loads = {3, 4};
  assert(!loads.accepts(1) && !loads.accepts(2));
  assert(!loads.useAsBacking(2, true, false));
  assert(loads.useAsBacking(4, true, false));
  assert(!loads.useAsBacking(3, true, true));
  assert(!loads.provisional);
  loads = {};
  assert(!loads.accepts(3) && !loads.accepts(4));
}

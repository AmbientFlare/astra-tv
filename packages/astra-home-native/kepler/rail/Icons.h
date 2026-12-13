#pragma once

// Rail icons from Lucide 0.468.0 (ISC licence; see NOTICES.md),
// drawn on a 24 x 24 grid with a 2-unit round stroke. Each shape is baked
// to absolute M, L, C, Q, A and Z commands so the parser stays small.
// Generated from the lucide-react package; do not edit by hand.

#include <cstring>

namespace astrahome {

struct RailIconPath {
  char const* id;
  char const* path;
};

inline constexpr RailIconPath kRailIcons[] = {
    // circle-user-round
    {"profile",
     "M 18 20 A 6 6 0 0 0 6 20 M 8 10 A 4 4 0 0 1 16 10 A 4 4 0 0 1 8 10 "
     "Z M 2 12 A 10 10 0 0 1 22 12 A 10 10 0 0 1 2 12 Z"},
    // house
    {"home",
     "M 15 21 L 15 13 A 1 1 0 0 0 14 12 L 10 12 A 1 1 0 0 0 9 13 L 9 21 "
     "M 3 10 A 2 2 0 0 1 3.709 8.472 L 10.709 2.473 "
     "A 2 2 0 0 1 13.291 2.473 L 20.291 8.472 A 2 2 0 0 1 21 10 L 21 19 "
     "A 2 2 0 0 1 19 21 L 5 21 A 2 2 0 0 1 3 19 Z"},
    // search
    {"search",
     "M 3 11 A 8 8 0 0 1 19 11 A 8 8 0 0 1 3 11 Z M 21 21 L 16.7 16.7"},
    // film
    {"movies",
     "M 5 3 L 19 3 A 2 2 0 0 1 21 5 L 21 19 A 2 2 0 0 1 19 21 L 5 21 "
     "A 2 2 0 0 1 3 19 L 3 5 A 2 2 0 0 1 5 3 Z M 7 3 L 7 21 M 3 7.5 "
     "L 7 7.5 M 3 12 L 21 12 M 3 16.5 L 7 16.5 M 17 3 L 17 21 M 17 7.5 "
     "L 21 7.5 M 17 16.5 L 21 16.5"},
    // tv
    {"tv",
     "M 4 7 L 20 7 A 2 2 0 0 1 22 9 L 22 20 A 2 2 0 0 1 20 22 L 4 22 "
     "A 2 2 0 0 1 2 20 L 2 9 A 2 2 0 0 1 4 7 Z M 17 2 L 12 7 L 7 2"},
    // library
    {"collections",
     "M 16 6 L 20 20 M 12 6 L 12 20 M 8 8 L 8 20 M 4 4 L 4 20"},
    // folder
    {"folder",
     "M 20 20 A 2 2 0 0 0 22 18 L 22 8 A 2 2 0 0 0 20 6 L 12.1 6 "
     "A 2 2 0 0 1 10.41 5.1 L 9.6 3.9 A 2 2 0 0 0 7.93 3 L 4 3 "
     "A 2 2 0 0 0 2 5 L 2 18 A 2 2 0 0 0 4 20 Z"},
    // radio
    {"live",
     "M 4.9 19.1 C 1 15.2 1 8.8 4.9 4.9 M 7.8 16.2 "
     "C 5.5 13.9 5.5 10.1 7.8 7.7 M 10 12 A 2 2 0 0 1 14 12 "
     "A 2 2 0 0 1 10 12 Z M 16.2 7.8 C 18.5 10.1 18.5 13.9 16.2 16.3 "
     "M 19.1 4.9 C 23 8.8 23 15.1 19.1 19"},
    // music
    {"music",
     "M 9 18 L 9 5 L 21 3 L 21 16 M 3 18 A 3 3 0 0 1 9 18 "
     "A 3 3 0 0 1 3 18 Z M 15 16 A 3 3 0 0 1 21 16 A 3 3 0 0 1 15 16 Z"},
    // list-music
    {"playlist",
     "M 21 15 L 21 6 M 18.5 18 A 2.5 2.5 0 1 0 18.5 13 "
     "A 2.5 2.5 0 0 0 18.5 18 Z M 12 12 L 3 12 M 16 6 L 3 6 M 12 18 "
     "L 3 18"},
    // network
    {"tailscale",
     "M 17 16 L 21 16 A 1 1 0 0 1 22 17 L 22 21 A 1 1 0 0 1 21 22 "
     "L 17 22 A 1 1 0 0 1 16 21 L 16 17 A 1 1 0 0 1 17 16 Z M 3 16 "
     "L 7 16 A 1 1 0 0 1 8 17 L 8 21 A 1 1 0 0 1 7 22 L 3 22 "
     "A 1 1 0 0 1 2 21 L 2 17 A 1 1 0 0 1 3 16 Z M 10 2 L 14 2 "
     "A 1 1 0 0 1 15 3 L 15 7 A 1 1 0 0 1 14 8 L 10 8 A 1 1 0 0 1 9 7 "
     "L 9 3 A 1 1 0 0 1 10 2 Z M 5 16 L 5 13 A 1 1 0 0 1 6 12 L 18 12 "
     "A 1 1 0 0 1 19 13 L 19 16 M 12 12 L 12 8"},
    // settings
    {"settings",
     "M 12.22 2 L 11.78 2 A 2 2 0 0 0 9.78 4 L 9.78 4.18 "
     "A 2 2 0 0 1 8.78 5.91 L 8.35 6.16 A 2 2 0 0 1 6.35 6.16 L 6.2 6.08 "
     "A 2 2 0 0 0 3.47 6.81 L 3.25 7.19 A 2 2 0 0 0 3.98 9.92 "
     "L 4.13 10.02 A 2 2 0 0 1 5.13 11.74 L 5.13 12.25 "
     "A 2 2 0 0 1 4.13 13.99 L 3.98 14.08 A 2 2 0 0 0 3.25 16.81 "
     "L 3.47 17.19 A 2 2 0 0 0 6.2 17.92 L 6.35 17.84 "
     "A 2 2 0 0 1 8.35 17.84 L 8.78 18.09 A 2 2 0 0 1 9.78 19.82 "
     "L 9.78 20 A 2 2 0 0 0 11.78 22 L 12.22 22 A 2 2 0 0 0 14.22 20 "
     "L 14.22 19.82 A 2 2 0 0 1 15.22 18.09 L 15.65 17.84 "
     "A 2 2 0 0 1 17.65 17.84 L 17.8 17.92 A 2 2 0 0 0 20.53 17.19 "
     "L 20.75 16.8 A 2 2 0 0 0 20.02 14.07 L 19.87 13.99 "
     "A 2 2 0 0 1 18.87 12.25 L 18.87 11.75 A 2 2 0 0 1 19.87 10.01 "
     "L 20.02 9.92 A 2 2 0 0 0 20.75 7.19 L 20.53 6.81 "
     "A 2 2 0 0 0 17.8 6.08 L 17.65 6.16 A 2 2 0 0 1 15.65 6.16 "
     "L 15.22 5.91 A 2 2 0 0 1 14.22 4.18 L 14.22 4 A 2 2 0 0 0 12.22 2 "
     "Z M 9 12 A 3 3 0 0 1 15 12 A 3 3 0 0 1 9 12 Z"},
};

// The path for a rail icon id, or the folder icon for one it does not know.
inline char const* railIconPath(char const* id) {
  char const* fallback = nullptr;
  for (auto const& icon : kRailIcons) {
    if (std::strcmp(icon.id, id) == 0) return icon.path;
    if (std::strcmp(icon.id, "folder") == 0) fallback = icon.path;
  }
  return fallback;
}

}  // namespace astrahome

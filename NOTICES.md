# Third-Party Notices

Astra is built with the following open source software. This file exists
to satisfy attribution requirements and give credit where it's due — it
does not change the license terms of Astra itself (see LICENSE.md).

---

## React

MIT License

Copyright (c) Meta Platforms, Inc. and affiliates.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

---

## React Native

MIT License

Copyright (c) Meta Platforms, Inc. and affiliates.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

---

## FlashList

`@shopify/flash-list`, MIT License

Copyright 2022-present, Shopify Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

---

## tailscale-rs and its Rust dependencies

Astra's Tailscale support is a prebuilt native module
(`packages/astra-tailnet/dist/`) built on
[tailscale-rs](https://github.com/tailscale/tailscale-rs), BSD 3-Clause,
Copyright (c) 2026 Tailscale Inc & contributors, with small local changes.
The module also includes a number of open source Rust crates. Their
licenses, with every crate name and version, are in
[packages/astra-tailnet/THIRD_PARTY_LICENSES.md](packages/astra-tailnet/THIRD_PARTY_LICENSES.md).

Tailscale is a trademark of Tailscale Inc. Astra is not affiliated with,
endorsed by, or sponsored by Tailscale Inc.

---

## Compatibility disclosure (not a license dependency)

Astra connects to Jellyfin media servers over their publicly documented
API. No Jellyfin source code, SDK, or client library is included in or
distributed with Astra — all server communication is implemented
independently by the Astra project. Jellyfin is a trademark of its
respective owners. Astra is an independent client and is not affiliated
with, endorsed by, or sponsored by the Jellyfin project.

## A note on the Fire TV/Vega SDK

Astra also uses Amazon's `@amazon-devices/react-native-kepler` and
`@amazon-devices/vega-carousel` packages for Fire TV/Vega OS platform
integration. These are proprietary Amazon developer SDK software, not open source, and is used under the terms of Amazon's
Fire TV developer program rather than an open source license. They are
listed here for transparency, not as an open source credit.

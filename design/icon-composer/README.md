# ReadEz app icon — Icon Composer (real Liquid Glass)

These flat SVG layers are made for Apple's **Icon Composer** (free, no developer account:
https://developer.apple.com/icon-composer/). Icon Composer adds the real system Liquid Glass —
the squircle, refraction, specular highlights and shadows — so keep the artwork flat.

## Steps
1. Open Icon Composer → **New**.
2. **Background** (right panel): choose *Gradient*, top `#5DB0FF`, bottom `#1638A8`.
3. Drag the layers in this order (bottom → top), each as its own **group** so they get separate glass depth:
   `1-page-stack.svg`, `2-pages.svg`, `3-text-lines.svg`, `4-ribbon.svg`.
4. Suggested settings:
   - Group *pages*: Liquid Glass **on**, Translucency ~40%, Specular **on**, Shadow *Neutral*.
   - Group *text-lines*: Liquid Glass **off** (or Translucency 20%), Opacity ~35%.
   - Group *ribbon*: Liquid Glass **on**, Specular **on**, Shadow *Chromatic*.
5. Check the Light / Dark / Clear / Tinted previews at the bottom.
6. **File → Save** as `design/icon-composer/ReadEz.icon` (keeps it editable).
7. **File → Export…** → macOS, *Default* appearance, **1024 px PNG** → save as
   `design/icon-composer/ReadEz-1024.png`.
8. Tell Claude (or run): `pnpm tauri icon design/icon-composer/ReadEz-1024.png`

Note: a PNG export bakes in the default look. The live light/dark/tinted variants need the `.icon`
compiled into an asset catalog with `actool`, which ships with Xcode (several GB) — optional.

# MiaOfficeManager brand kit

Start with the [root style guide](../STYLE-GUIDE.md) or open the illustrated [PDF](brand-guide.pdf) and [browser edition](brand-guide.html). The [design system](DESIGN.md) covers the desktop app in detail.

| Asset | Contents |
|---|---|
| [Mark](logo/mark/) | Light and dark masters, solid-bg variants and PNGs from 16 to 1024 px |
| [Lockups](logo/lockup/) | Outlined horizontal and stacked SVGs in both themes and PNG exports |
| [Desktop icons](app-icon/) | App tile masters, PNGs, macOS ICNS and Windows ICO |
| [Web icons](web/) | Favicon SVG, ICO and PNG plus Apple touch icon |
| [Color](colors/) | Light and dark CSS and JSON tokens, Adobe swatches and a palette sheet |
| [Typography](fonts/) | Sora, IBM Plex Mono and JetBrains Mono with their SIL Open Font licenses |
| [Reference](reference/studio/) | App screenshots. The light and dark home views show the current identity. |
| [Social](social/) | Preview images for the home and WhatsApp pages |

The project name and mark identify MiaOfficeManager. Use the provided artwork when referring to the project. The source code is [MIT licensed](../LICENSE).

## Regenerate the assets

From the repository root with Python 3.9 or later:

```sh
pip install pillow fonttools
python3 branding/source/build.py
```

The generator reads the renderer’s light and dark colors and outlines the Sora wordmark. It also updates the icon files used by Electron Builder. You can run individual steps with `logos`, `app-icon`, `web`, `colors`, `social`, `social-whatsapp` or `guide`. Set `CHROME` to the Chrome binary if it is elsewhere. The macOS ICNS requires `iconutil`.

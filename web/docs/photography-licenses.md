# User-owned photography sources and authorization

The user operating [awoelexuan.com](https://awoelexuan.com/) explicitly
authorized these photographs for IELTS Workbench in this task on 2026-08-05.
The authorization recorded for every item is:
**User-owned; authorized for IELTS Workbench on 2026-08-05**.

This is a project-specific authorization, not a public license or permission
for unrelated reuse. The photographs are decorative study imagery and are
never evidence for an IELTS answer. Each bundled derivative was downloaded
from the site's public storage on 2026-08-05, resized to a maximum 1600 px
edge, encoded as WebP, and written with metadata stripped. The application
loads only these local derivatives and does not hotlink the originals.

Credit for all records: **awoelexuan.com — user-owned photography**.

| Study use | Local file | Original image URL | Authorization | Focal point | Local transform |
| --- | --- | --- | --- | --- | --- |
| Today | `owner-travel-110-sunset.webp` | [travel-110.jpg](https://storage.googleapis.com/shane-photos/photos/travel/travel-110.jpg) | User-owned; authorized for IELTS Workbench on 2026-08-05 | `44% 48%` | Downloaded 2026-08-05; max 1600 px; WebP quality 79; metadata stripped |
| Listening | `owner-travel-083-window-profile.webp` | [travel-083.jpg](https://storage.googleapis.com/shane-photos/photos/travel/travel-083.jpg) | User-owned; authorized for IELTS Workbench on 2026-08-05 | `54% 50%` | Downloaded 2026-08-05; max 1600 px; WebP quality 79; metadata stripped |
| Reading | `owner-travel-067-seaside-window.webp` | [travel-067.jpg](https://storage.googleapis.com/shane-photos/photos/travel/travel-067.jpg) | User-owned; authorized for IELTS Workbench on 2026-08-05 | `56% 54%` | Downloaded 2026-08-05; max 1600 px; WebP quality 79; metadata stripped |
| Writing | `owner-portrait-155-double-exposure.webp` | [portrait-155.jpg](https://storage.googleapis.com/shane-photos/photos/portrait/portrait-155.jpg) | User-owned; authorized for IELTS Workbench on 2026-08-05 | `58% 48%` | Downloaded 2026-08-05; max 1600 px; WebP quality 79; metadata stripped |
| Speaking | `owner-portrait-074-forest-walk.webp` | [portrait-074.jpg](https://storage.googleapis.com/shane-photos/photos/portrait/portrait-074.jpg) | User-owned; authorized for IELTS Workbench on 2026-08-05 | `50% 50%` | Downloaded 2026-08-05; max 1600 px; WebP quality 79; metadata stripped |
| Coastal practice | `owner-nature-014-mountain-reflection.webp` | [nature-014.jpg](https://storage.googleapis.com/shane-photos/photos/nature/nature-014.jpg) | User-owned; authorized for IELTS Workbench on 2026-08-05 | `50% 52%` | Downloaded 2026-08-05; max 1600 px; WebP quality 79; metadata stripped |
| Library | `owner-night-003-stair-light.webp` | [night-003.jpg](https://storage.googleapis.com/shane-photos/photos/night/night-003.jpg) | User-owned; authorized for IELTS Workbench on 2026-08-05 | `52% 50%` | Downloaded 2026-08-05; max 1600 px; WebP quality 79; metadata stripped |
| Editorial | `owner-travel-117-waterfront.webp` | [travel-117.jpg](https://storage.googleapis.com/shane-photos/photos/travel/travel-117.jpg) | User-owned; authorized for IELTS Workbench on 2026-08-05 | `50% 55%` | Downloaded 2026-08-05; max 1600 px; WebP quality 79; metadata stripped |
| Vocabulary | `owner-portrait-156-tree-shadow.webp` | [portrait-156.jpg](https://storage.googleapis.com/shane-photos/photos/portrait/portrait-156.jpg) | User-owned; authorized for IELTS Workbench on 2026-08-05 | `52% 44%` | Downloaded 2026-08-05; max 1600 px; WebP quality 79; metadata stripped |
| Login | `owner-nature-020-blue-lake.webp` | [nature-020.jpg](https://storage.googleapis.com/shane-photos/photos/nature/nature-020.jpg) | User-owned; authorized for IELTS Workbench on 2026-08-05 | `50% 54%` | Downloaded 2026-08-05; max 1600 px; WebP quality 79; metadata stripped |

## Reproduction

Run `node scripts/prepare-owner-photos.mjs` from `web/`. The script downloads
generation-pinned originals, verifies every source SHA-256, produces local
WebP derivatives, strips metadata, and rejects any output at or above 350 KB.

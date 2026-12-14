# Paperback Thai Extensions (0.8.x)

พอร์ตส่วนเสริมภาษาไทย (`th`) จาก [keiyoushi/extensions-source](https://github.com/keiyoushi/extensions-source) มาอยู่ในรูปแบบ Extension Repository สำหรับแอป **Paperback เวอร์ชัน 0.8.x** (เวอร์ชันล่าสุดบน App Store คือ **v0.8.11** ใช้ `@paperback/types@0.8.7` และ `@paperback/toolchain@0.8.7`)

### ลิงก์ Repository สำหรับเพิ่มในแอป Paperback (iOS)
```text
https://bpa111111.github.io/paperback-thai-extensions
```
หรือเปิดลิงก์ด้านบนบน iPhone/iPad แล้วกดปุ่ม **Add to Paperback** ได้ทันที

> **หมายเหตุสำคัญด้านความเข้ากันได้**
> - รองรับ **Paperback 0.8.x บน App Store** เท่านั้น (**ไม่รองรับ** Paperback 0.9 TestFlight เนื่องจากโครงสร้าง SDK ไม่เข้ากัน)
> - แหล่งที่มีเรท `ADULT` (18+) ต้องเปิดแสดงเนื้อหาผู้ใหญ่ในการตั้งค่าโปรไฟล์ของแอป Paperback ก่อนจึงจะมองเห็น

---

## รายชื่อ Extension ที่แปลงแล้วทั้งหมด (34 แหล่ง)

### กลุ่ม Theme: MangaThemesia (23 แหล่ง)
| Source ID | ชื่อที่แสดง | เว็บไซต์ | Content Rating | หมายเหตุ |
| :--- | :--- | :--- | :--- | :--- |
| `Doujin69` | Doujin69 | https://doujin69.com | `ADULT` | path `/doujin` |
| `DoujinMoon` | Doujin Moon | https://doujinmoon.com | `ADULT` | |
| `EcchiDoujin` | Ecchi-Doujin | https://ecchi-doujin.com | `ADULT` | path `/doujin` |
| `FinManga` | Fin Manga | https://www.fin-manga.com | `MATURE` | |
| `FlashManga` | Flash-Manga | https://www.flash-manga.net | `EVERYONE` | เรียงตอนกลับด้าน |
| `GodDoujin` | God-Doujin | https://god-doujin.com | `ADULT` | selector ประเภทภาษาไทย |
| `GodhMan` | GodhMan | https://www.godhman.net | `ADULT` | |
| `GoManga` | Go Manga | https://www.go-manga.com | `MATURE` | |
| `InuManga` | Inu Manga | https://www.inu-manga.net | `MATURE` | |
| `MangaNeko` | Manga-Neko | https://manga-neko.com | `MATURE` | |
| `Mangastep` | Mangastep | https://mangastep.com | `MATURE` | |
| `NTRManga` | NTR-Manga | https://www.ntr-manga.net | `ADULT` | |
| `One08Read` | 108Read | https://www.108read.com | `ADULT` | |
| `One668Manga` | 1668Manga | https://1668manga.com | `MATURE` | ไม่ส่ง header `Referer` |
| `ReaperTrans` | ReaperTrans | https://reapertrans.com | `MATURE` | |
| `SingManga` | SingManga | https://www.sing-manga.com | `EVERYONE` | |
| `SlowManga` | Slow Manga | https://www.slow-manga.net | `MATURE` | |
| `Sodsaime` | สดใสเมะ | https://www.xn--l3c0azab5a2gta.com | `MATURE` | |
| `SpeedManga` | Speed Manga | https://speed-manga.com | `MATURE` | |
| `TanukiManga` | Tanuki-Manga | https://www.tanuki-manga.net | `MATURE` | |
| `ThaiManga` | ThaiManga | https://www.thaimanga.net | `MATURE` | |
| `ToomTamManga` | ToomTam-Manga | https://toomtam-manga.com | `MATURE` | selector ผู้เขียน/ศิลปิน/พิมพ์ภาษาไทย |
| `ToonHunter` | ToonHunter | https://toonhunter.com | `ADULT` | |

### กลุ่ม Theme: Madara (5 แหล่ง)
| Source ID | ชื่อที่แสดง | เว็บไซต์ | Content Rating | หมายเหตุ |
| :--- | :--- | :--- | :--- | :--- |
| `Cat300` | Cat300 | https://cat-300.com | `ADULT` | |
| `DoujinLc` | Doujin-Lc | https://doujin-lc.net | `ADULT` | path `/doujin`, `.reading-content img` |
| `DoujinxH` | Doujinx-H | https://doujinx-h.com | `ADULT` | path `/doujin`, `ajax/chapters/` |
| `DoujinZa` | DoujinZa | https://doujinza.com | `ADULT` | path `/doujin` |
| `MangaLc` | Manga-Lc | https://manga-lc.net | `MATURE` | `.reading-content img` |

### กลุ่ม Custom Thai Sites (6 แหล่ง)
| Source ID | ชื่อที่แสดง | เว็บไซต์ | Content Rating | กลไกหลัก |
| :--- | :--- | :--- | :--- | :--- |
| `Nekopost` | Nekopost | https://www.nekopost.net | `MATURE` | JSON API + ถอดรหัส CryptoJS AES (`cinfo`) |
| `Niceoppai` | Niceoppai | https://www.niceoppai.net | `MATURE` | HTML + แบ่งหน้ารายชื่อตอนแบบขนาน |
| `KingsManga` | KingsManga | https://www.kingsmanga.net | `MATURE` | HTML + WP REST API (`/wp-json/wp/v2/categories`) |
| `Manga168` | Manga168 | https://manga168x.com | `MATURE` | API + Next.js payload + XOR base64 (`v=2`) |
| `Toonjai` | Toonjai | https://toonjai.com | `MATURE` | Next.js App Router RSC (`_rsc` + `RSC: 1`) |
| `WhyToon` | WhyToon | https://whytoon.com | `MATURE` | tRPC API (`content.search`) + Next.js payload |

---

## แหล่งที่ไม่ได้รวมไว้ (9 แหล่ง — ข้อจำกัดของ Paperback 0.8)

รันไทม์ JavaScript ของ Paperback 0.8 ไม่มี API สำหรับถอดรหัส/วาดภาพระดับพิกเซล (Android `Bitmap` / `Canvas`) จึงข้าม 9 แหล่งต่อไปนี้:
- **สลับช่องภาพ (Image Scrambling)**: `Doodmanga`, `MangaIsekaiThai`, `MangaKimi`, `ManhuaBug`, `ManhuaThai`, `ManhwaBreakup`, `OreManga`
- **ซ้อนเลเยอร์ข้อความทับภาพ (Layered Images)**: `HentaiThai`, `HentaiThai.net`

---

## วิธีใช้งาน (Build & Host บน GitHub Pages)

### 1. ทดสอบและ Build ในเครื่อง
```bash
npm install
npm run typecheck
npm test
npm run bundle
```
ไฟล์สำหรับโฮสต์จะถูกสร้างไว้ในโฟลเดอร์ `bundles/` (มี `versioning.json` และโฟลเดอร์ของแต่ละ source)

สำหรับทดสอบในเครือข่ายวงเดียวกัน (LAN) สามารถรัน:
```bash
npm run serve
```
แล้วนำ URL ที่แสดงไปเพิ่มในแอป Paperback บน iOS

### 2. โฮสต์ถาวรด้วย GitHub Pages
1. Push โปรเจกต์นี้ขึ้น GitHub repository (สาขา `main`)
2. เปิด GitHub Actions และตั้ง **Settings → Pages → Source** เป็นสาขา `gh-pages` (root `/`)
3. หลัง workflow `.github/workflows/main.yml` ทำงานเสร็จ จะได้ Repository URL เป็น:
   ```text
   https://<username>.github.io/<repo-name>
   ```
   (สำหรับ repo นี้คือ `https://bpa111111.github.io/paperback-thai-extensions`)
4. ในแอป **Paperback (iOS)** ไปที่ **Settings → External Repositories → Add** แล้ววาง URL ด้านบน หรือเปิดหน้าเว็บด้วย Safari บน iOS แล้วกดปุ่ม **Add to Paperback**

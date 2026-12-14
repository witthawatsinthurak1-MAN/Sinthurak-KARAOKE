# Sinthurak KARAOKE (Google Apps Script + Sheets + Bootstrap 5)

เว็บคาราโอเกะที่มีหน้าจอหลักและรีโมตมือถือ ขอเพลงผ่าน QR Code, คิวเพลง, YouTube player, เอฟเฟกต์เสียงเชียร์ และธีมเทศกาล

## สิ่งที่ต้องมี
- Google Account
- Google Sheets
- Google Apps Script
- YouTube Data API v3 API Key
- Git และ Node.js (สำหรับใช้ clasp เพื่อซิงก์ GitHub)

## 1) สร้างฐานข้อมูล
1. สร้าง Google Sheets ใหม่
2. เปิด Extensions > Apps Script
3. วางไฟล์ `.gs` และสร้างไฟล์ HTML ตามรายชื่อในโปรเจกต์
4. เลือกฟังก์ชัน `setupProject` แล้วกด Run และอนุญาตสิทธิ์
5. ตรวจสอบว่ามีชีต `Rooms` และ `Queue`

## 2) ตั้งค่า YouTube API
1. ไปที่ Google Cloud Console: https://console.cloud.google.com/
2. สร้างหรือเลือก Project
3. เปิด YouTube Data API v3
4. สร้าง API Key
5. Apps Script > Project Settings > Script Properties เพิ่ม `KP_ADMIN_PIN` เป็นรหัสผ่านผู้ดูแลที่คาดเดายาก
6. Deploy เว็บก่อน แล้วเปิด URL ตามด้วย `?page=admin`
7. วาง API Key และรหัสผู้ดูแล แล้วกดบันทึก

อย่าใส่ API Key หรือ KP_ADMIN_PIN ลงในไฟล์ Source Code หรือ GitHub

## 3) Deploy
1. Apps Script > Deploy > New deployment
2. Select type: Web app
3. Execute as: Me
4. Who has access: Anyone (หรือ Anyone with Google account ตามความเหมาะสม)
5. Deploy และคัดลอก URL
6. เปิด URL เพื่อสร้างห้องใหม่

## 4) ใช้งาน
- หน้าจอหลัก: เปิด Web App URL
- มือถือ: สแกน QR Code ที่หน้าจอหลัก หรือเปิด `WEB_APP_URL?page=remote&room=รหัสห้อง`
- Admin: `WEB_APP_URL?page=admin`

## 5) เชื่อม GitHub ด้วย clasp (แนะนำ)
ติดตั้ง Node.js แล้วเปิด Terminal ในโฟลเดอร์โปรเจกต์:
```bash
npm install -g @google/clasp
clasp login
clasp create --type standalone --title "KARAOKE PARTY"
```
ถ้าใช้ Apps Script ที่สร้างจาก Google Sheets ให้เปิด Apps Script > Project Settings แล้วคัดลอก Script ID จากนั้นสร้างไฟล์ `.clasp.json`:
```json
{"scriptId":"ใส่_SCRIPT_ID","rootDir":"."}
```
จากนั้น:
```bash
clasp push
clasp pull
git init
git add .
git commit -m "Initial KARAOKE PARTY"
git branch -M main
git remote add origin https://github.com/USERNAME/KARAOKE-PARTY.git
git push -u origin main
```
อย่า commit ไฟล์ที่มี API Key หรือข้อมูลลับ

## ข้อจำกัดที่ควรทราบ
- YouTube Data API มี quota; การค้นหาแต่ละครั้งใช้ quota ค่อนข้างสูง ควรหลีกเลี่ยงการค้นหาถี่
- วิดีโอบางรายการปิดการฝัง (embedding) หรือมีข้อจำกัดตามประเทศ/บัญชี จึงเล่นใน iframe ไม่ได้
- การควบคุมเสียงจากมือถืออาศัยการส่งคำสั่งไปยังจอหลัก จอหลักต้องเปิดเว็บค้างไว้และออนไลน์
- เสียงเชียร์เป็นเสียงสังเคราะห์จาก Web Audio API ในเบราว์เซอร์ของจอหลัก
- ไฟล์ MP3/MP4 ที่เลือกจากเครื่องเล่นเฉพาะอุปกรณ์นั้น ไม่ได้สตรีมไปยังมือถือหรือทีวี
- การลดเสียงร้องใช้แนวคิด center-channel cancellation สำหรับไฟล์ MP3 ที่มีเสียงร้องอยู่กลางมิกซ์ ผลลัพธ์ขึ้นกับไฟล์ และอาจทำให้เสียงเครื่องดนตรีบางส่วนหายไปด้วย
- การปรับคีย์แบบ pitch-shift คุณภาพสูงยังไม่รวมในรุ่นเริ่มต้นนี้
- ระบบนี้เป็นต้นแบบใช้งานจริงระดับงานส่วนตัว/งานเลี้ยง ยังไม่ใช่ระบบที่ผ่านการทดสอบโหลดสูงหรือระบบความปลอดภัยระดับองค์กร

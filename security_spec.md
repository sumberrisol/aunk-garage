# Security Specification — AUNK GARAGE

## 1. Data Invariants
1. **PII Isolation**: Data pribadi pelanggan (`customerName`, `customerPhone`, `customerEmail`, `customerAddress`) hanya disimpan di `/orders/{orderId}` dan hanya boleh dibaca oleh pemilik (`ownerUid == request.auth.uid`) atau admin (`isAdmin()`). Pelacakan publik di `/public_tracking/{bookingCode}` hanya menyimpan status non-PII dan tidak mengizinkan `list` publik.
2. **Ownership Integrity**: Saat membuat order (`/orders/{orderId}`), `ownerUid` harus sama dengan `request.auth.uid` dan bersifat immutable setelah dibuat.
3. **Admin Escalation Protection**: Hak admin hanya berasal dari 2 email Google terverifikasi (`email_verified == true`): Pemilik Utama (`sahrul.habibi645@gmail.com`) dan Co-Admin (`iqbal.kerja@gmail.com`). Seluruh akun di luar keduanya hanya berperan sebagai pelanggan. Penulisan ke `/admins/{uid}` dan `/admin_emails/{emailId}` ditutup total.
4. **Action-Based Customer Updates**: Pelanggan hanya dapat memperbarui `courierIn`, `resiIn`, `shippingInStatus`, `status` (hanya ke `paket_dikirim`), `notes`, `progressPercent`, dan `updatedAt` pada order mereka sendiri (dan hanya sebelum status terminal `selesai` / `dibatalkan`). Field `resiOut`, `courierOut`, `shippingOutStatus`, `mechanicNote`, dan `estimatedDone` hanya dapat diubah admin.
5. **Atomicity Guarantee**: Saat membuat order, dokumen `/public_tracking/{bookingCode}` dibuat bersamaan (`batch.commit()`) sehingga status dan `ownerUid` tersinkronisasi (`existsAfter`).
6. **Notification Isolation**: Notifikasi di `/notifications/{notifId}` hanya dapat dibaca/diperbarui status `isRead` oleh `recipientUid == request.auth.uid`. Admin dapat membuat notifikasi untuk pelanggan ketika status berubah; pelanggan hanya dapat membuat notifikasi untuk dirinya sendiri saat membuat booking baru.
7. **Temporal & Size Bounds**: Semua `createdAt` dan `updatedAt` harus sama dengan `request.time`. Semua string memiliki batas panjang maksimum dan semua ID dokumen harus cocok dengan `^[a-zA-Z0-9_\\-]+$`.

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. Shadow field on order creation: `{ ..., isAdmin: true }`.
2. Identity spoofing on order creation: `{ ..., ownerUid: "other-user-uid" }`.
3. Public PII read attempt on `/orders/{orderId}` without ownership or admin.
4. Blanket `list` scraping on `/orders` by a regular user without `where('ownerUid', '==', uid)`.
5. Public `list` scraping on `/public_tracking` without ownership or admin.
6. Customer attempting to forge `resiOut` / `courierOut` / `mechanicNote` on their own order.
7. Customer attempting to mark their own order as `selesai`.
8. Unverified email spoof trying to claim admin access (`email: "sahrul.habibi645@gmail.com", email_verified: false`).
9. Modifying a terminal order (`status == 'selesai'`) as a non-admin customer.
10. Overlong string / Resource Poisoning (`notes` > 600 chars or document ID > 128 chars).
11. Client-forged timestamp (`createdAt` != `request.time`).
12. Reading or marking another user's notification as read (`recipientUid != request.auth.uid`).

## 3. Master Source of Truth
- `/orders/{orderId}` is the source of truth for booking records; `ownerUid` grants read/limited update access to the customer and its `/timeline` subcollection.
- `/public_tracking/{bookingCode}` mirrors non-PII status fields for exact-code lookup.
- `/workshop_settings/main` is publicly readable, admin-writable.
- `/testimonials/{testimonialId}` is publicly readable, verified-user creatable (with `ownerUid == request.auth.uid`), owner/admin deletable.

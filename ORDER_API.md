# TimberFlow Order API

## Base URL

```text
https://assembly.vikifurniture.com:8090/api
```

## Authentication

Use a Dispatcher or Super Admin PocketBase account:

```http
POST /api/collections/users/auth-with-password
Content-Type: application/json
```

```json
{
  "identity": "dispatcher@service.com",
  "password": "YOUR_PASSWORD"
}
```

Use the returned token on protected requests:

```http
Authorization: Bearer PB_AUTH_TOKEN
```

## Get Orders

```http
GET /api/collections/orders/records?perPage=500
Authorization: Bearer PB_AUTH_TOKEN
```

Get one order:

```http
GET /api/collections/orders/records/RECORD_ID
Authorization: Bearer PB_AUTH_TOKEN
```

Find by business order ID:

```http
GET /api/collections/orders/records?filter=order_id='AMZ-10001'
Authorization: Bearer PB_AUTH_TOKEN
```

## Create Order

```http
POST /api/collections/orders/records
Authorization: Bearer PB_AUTH_TOKEN
Content-Type: application/json
```

```json
{
  "order_id": "AMZ-10001",
  "platform": "Amazon",
  "customer_name": "Customer Name",
  "customer_phone": "9876543210",
  "customer_address": "Full address",
  "city": "Mumbai",
  "state": "MH",
  "pincode": "400001",
  "product_sku": "SKU-123",
  "assembly_payout": 500,
  "status": "Unassigned",
  "assembly_status": "Unassigned",
  "payment_status": "Unpaid",
  "payment_type": "Company Pay",
  "delivery_status": "Pending",
  "delivery_date": "2026-09-25",
  "promise_date": "2026-09-25"
}
```

## Update Order Status

```http
PATCH /api/collections/orders/RECORD_ID
Authorization: Bearer PB_AUTH_TOKEN
Content-Type: application/json
```

```json
{
  "status": "Completed",
  "assembly_status": "Completed",
  "delivery_status": "Delivered"
}
```

## Live Updates

The external app can subscribe to PocketBase Realtime events for the `orders` collection. It will receive `create`, `update`, and `delete` events.

```javascript
import PocketBase from 'pocketbase';

const pb = new PocketBase(
  'https://assembly.vikifurniture.com:8090'
);

await pb.collection('users').authWithPassword(
  'dispatcher@service.com',
  'YOUR_PASSWORD'
);

await pb.collection('orders').subscribe('*', (event) => {
  console.log(event.action);
  console.log(event.record);

  // Synchronize event.record into the other app.
});

// Stop listening when needed:
// await pb.collection('orders').unsubscribe('*');
```

Recommended synchronization flow:

1. Authenticate.
2. Download all orders.
3. Store orders using `order_id` as the external key.
4. Subscribe to order changes.
5. Apply create, update, and delete events.
6. Re-fetch an order if an event is missed.

## Important Fields

| Field | Purpose |
| --- | --- |
| `order_id` | Unique business order ID |
| `status` | Job status |
| `assembly_status` | Assembly job status |
| `assigned_carpenter_name` | Assigned carpenter |
| `assigned_carpenter` | Carpenter user record ID |
| `payment_status` | Payment state |
| `delivery_status` | Delivery state |
| `assembly_payout` | Carpenter payout |
| `checklist` | Assembly checklist |
| `comments` | Order comments |
| `audit_logs` | Order history |
| `photos` | Before/after photos (legacy JSON or PocketBase file URLs) |
| `media_files` | PocketBase multi-file field (`FormData` binary uploads for photos/signatures) |
| `damage_report` | Damage or replacement details |
| `slot_window` | Preferred visit window (`09:00-12:00`, `12:00-15:00`, `15:00-18:00`, `18:00-21:00`) |
| `lat` / `lng` | Optional order coordinates for distance-scored routing |
| `version` | Optimistic concurrency version counter |
| `tracking_token` | Server-generated 24-char secret token for public tracking/rescheduling |
| `tech_access_pin` | Subcontractor access PIN (moved to `order_secrets` on creation) |

## Custom TimberFlow Endpoints (`pb_hooks/timberflow_api.pb.js`)

### 1. Send Customer OTP
Generates a 4-digit OTP server-side in `order_secrets` (resets `otp_attempts` to `0`, sets `orders.otp_sent = true`). Requires an authenticated `Super Admin`, `Dispatcher`, or assigned `Carpenter`.

```http
POST /api/timberflow/otp/send
Authorization: Bearer PB_AUTH_TOKEN
Content-Type: application/json
```

```json
{
  "orderId": "AMZ-10001"
}
```

Response (`200`):
```json
{
  "sent": true,
  "maskedPhone": "******3210"
}
```

### 2. Verify Customer OTP
Verifies the 4-digit OTP against `order_secrets`. Enforces a **5-attempt lockout** (`429`) before requiring a new OTP.

```http
POST /api/timberflow/otp/verify
Authorization: Bearer PB_AUTH_TOKEN
Content-Type: application/json
```

```json
{
  "orderId": "AMZ-10001",
  "otp": "4821"
}
```

Response (`200`):
```json
{
  "verified": true
}
```

### 3. Public Customer Tracking (Token-Protected)
Returns PII-safe order tracking details (first name only for technician, no customer phone/address). Requires the order's `tracking_token`.

```http
GET /api/timberflow/track/AMZ-10001?token=TRACKING_TOKEN
```

Response (`200`):
```json
{
  "orderId": "AMZ-10001",
  "platform": "Amazon",
  "jobStatus": "Assigned",
  "deliveryStatus": "Delivered",
  "promiseDate": "2026-09-25",
  "slotWindow": "09:00-12:00",
  "assignedCarpenter": "Ramesh",
  "photos": { "before": null, "after": null },
  "productReviewLink": "https://example.com/product-review",
  "sellerReviewLink": "https://example.com/seller-review"
}
```

### 4. Customer Self-Reschedule (Token-Protected)
Allows updating `promise_date` and `slot_window` before the job reaches `In Progress`, `Completed`, or `Cancelled` (returns `409` otherwise).

```http
POST /api/timberflow/track/AMZ-10001/reschedule
Content-Type: application/json
```

```json
{
  "promiseDate": "2026-09-26",
  "slotWindow": "12:00-15:00",
  "trackingToken": "TRACKING_TOKEN"
}
```

### 5. Direct Subcontractor Job Lookup
Unlocks a forwarded job link (`?job=...`) using its 4-digit `tech_access_pin` stored in `order_secrets` (5-attempt lockout returning `429`).

```http
POST /api/timberflow/direct-job
Content-Type: application/json
```

```json
{
  "jobId": "AMZ-10001",
  "pin": "7392"
}
```

### 6. Server-Side Transactional Auto-Allocation
Runs strict pincode + rank + capacity allocation inside a PocketBase transaction. Requires `Super Admin` or `Dispatcher` auth.

```http
POST /api/timberflow/auto-allocate
Authorization: Bearer PB_AUTH_TOKEN
```

Response (`200`):
```json
{
  "allocatedCount": 4,
  "uncoveredCount": 1
}
```

### 7. Payment Verification Webhook (Fail-Closed)
Marks `orders.payment_status = "Paid"` and appends a `CustomerPaymentReceived` record to `payout_ledger`. Requires `TIMBERFLOW_PAYMENT_WEBHOOK_SECRET` to be set on the server (returns `503` if unset, `401` on invalid `X-Webhook-Secret`).

```http
POST /api/timberflow/payments/webhook
X-Webhook-Secret: YOUR_WEBHOOK_SECRET
Content-Type: application/json
```

```json
{
  "orderId": "AMZ-10001",
  "paymentRef": "pay_Rzp123456",
  "amount": 500,
  "provider": "Razorpay"
}
```

## Additional Operational Collections

| Collection | Purpose |
| --- | --- |
| `installations` | Canonical state machine & optimistic `version` / `last_command_id` |
| `assignments` | Technician assignment history |
| `audit_events` | Immutable operational audit trail |
| `payout_ledger` | `Payout`, `Adjustment`, `DirectCustomerCollection`, and `CustomerPaymentReceived` ledger entries |
| `replacement_tickets` | Multi-round replacement part requests (`part_name`, `round`, `courier`, `awb_number`, `status`) |
| `expense_claims` | Rate-card validated extra charge claims (`claim_type`, `amount`, `paid_by`, `status`) |
| `order_secrets` | Staff-only collection storing `otp`, `tech_access_pin`, `otp_attempts`, and `pin_attempts` |
| `client_errors` | Frontend `ErrorBoundary` telemetry logs |

## Integration Notes

- Use `order_id` to match records between applications.
- Use PocketBase's internal `id` for direct record updates.
- Use a dedicated integration user instead of sharing a personal account.
- Reading and updating orders require authenticated access under the configured PocketBase rules.
- `otp` and `tech_access_pin` are isolated to `order_secrets` on creation and should never be read from `orders` by technician clients.
- The website must be online and connected to PocketBase for its changes to reach the external app.

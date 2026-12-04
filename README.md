# Photography studio website

A booking and portfolio site for a photographer, with a customer side and an owner dashboard.

- `client/`: React, Vite, Tailwind CSS, Axios, Socket.IO client
- `server/`: Node, Express, Sequelize (PostgreSQL), Socket.IO, Cloudinary, bcrypt, JWT, Jest

## Run it locally

You need Node 20.19 or newer (22 recommended) and PostgreSQL (or Docker).

```bash
docker compose up -d                 # or use your own PostgreSQL

cd server
cp .env.example .env                 # set JWT_SECRET, ADMIN_EMAIL and ADMIN_PASSWORD
npm install
npm run create-admin                 # creates the owner account (run again to reset its password)
npm run seed:demo                    # optional sample content
npm run dev                          # http://localhost:4000

cd ../client                         # in a second terminal
cp .env.example .env
npm install
npm run dev                          # http://localhost:5173
```

Owner sign-in is at `/admin/login`. Remove `ADMIN_PASSWORD` from `.env` after creating the account.

## How the site works

- **Visitors** see the public home page. Gallery, booking, reviews, chat and enquiries need sign-in.
- **After sign-in**, Home shows any current promo, the portfolio carousel, the latest projects and booking.
- **Gallery** lists projects. A project is one job: one card that opens all its photos and videos. Clients rate it
  (one rating each, which they can change) and comment on it (comments appear once the owner approves them).
- **Booking and price**: a client can book an open time at the listed price, or negotiate. They can offer their own price,
  date, length, place and terms, from scratch, from a package or about an upcoming booking. The photographer can accept,
  counter or decline, and can also offer a new price on a booking. Only the *other* side can accept the latest offer.
  Accepting saves a confirmed booking with those exact terms (or updates the existing one) and refuses overlapping sessions.
  Until then, nothing is booked, no time is held, and an existing booking stays as it was.
  The owner can also record a final change under Dashboard, Bookings, Edit; the client is notified.
- **Promos** (Dashboard, Promos): picture, headline, offer, code, words, optional start and end dates, on/off.
  They advertise only. They do not change prices, and codes are not checked automatically.

## First things to change

1. **Site content**: studio name, photographer, biography, achievements, contact details, categories, booking terms.
2. **Availability**: your session types, prices and open times. The demo prices (NGN) are made up.
3. **Projects**: delete the sample projects, then create your own and upload their photos and videos. Samples are labelled "Sample".

The browser tab title and social-sharing text before the page loads are in `client/index.html`; edit them too.
The demo creates no reviews. Reviews can only come from customers with a completed booking.

## Services to connect

**Cloudinary** (needed to upload photos, videos and promo pictures): create a free account at cloudinary.com, then copy the
cloud name, API key and API secret into the server settings (`CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`,
`CLOUDINARY_API_SECRET`) and restart the server.
The browser uploads straight to Cloudinary using a signature from the server, so the secret is never sent to the browser.
Images are delivered with `f_auto,q_auto` at several widths; videos with `q_auto`. Without keys you can still add media by address.
If you delete a Cloudinary item, the file is deleted too. A portrait you replace, or an upload you abandon before saving, stays in
your Cloudinary library.

**Email** (strongly recommended): set `SMTP_URL` (for example `smtps://user:password@smtp.host:465`) and `MAIL_FROM`.
It is used for booking messages, enquiry replies and password resets. Without it:
- booking confirmation is on screen, in the account and as a calendar file, but not by email;
- replies to enquiries from people without an account are **not delivered** (the dashboard says so);
- "Forgot password" is unavailable. The owner can reset their own password with `npm run create-admin`.

## Deploy

**API on Render**: push this folder to a Git repository and create a Blueprint from `render.yaml`.
Enter `CLIENT_URL` (your front-end address, no trailing slash; separate several with commas) and the Cloudinary values.

**API on Heroku**: deploy the `server` folder (`git subtree push --prefix server heroku main`), add Heroku Postgres,
and set `NODE_ENV=production`, `JWT_SECRET` (32+ random characters), `CLIENT_URL`, `DATABASE_SSL=no-verify` and the Cloudinary values.
`no-verify` encrypts the connection but does not verify the database certificate.

**Owner account in production**: run `npm run create-admin` in the host's shell. If your plan has none, run it on your computer
with the production `DATABASE_URL` (external address) and `DATABASE_SSL=true`.

**Front end on Vercel or Netlify**: set the project's root directory to `client`, and set `VITE_API_URL` (API address,
no `/api`) and `VITE_SITE_URL` (this site's address, used for the sitemap). Redeploy after changing either.

Check your host's current plans: services that sleep when idle will delay the first visit and drop live chat connections.

## API summary

All paths start with `/api`. Send `Authorization: Bearer <token>` where sign-in is needed.

| Area | Endpoints |
|---|---|
| Auth | `POST /auth/register`, `/auth/login`, `/auth/admin/login`, `/auth/logout`, `/auth/password`, `/auth/forgot`, `/auth/reset`; `GET, PATCH /auth/me` |
| Public | `GET /settings`, `/portfolio/counts`; `POST /analytics/view` |
| Signed in | `GET /portfolio`, `/projects`, `/projects/:id`, `/projects/:id/comments`, `/promos`, `/session-types`, `/availability?sessionTypeId=`, `/reviews`; `POST /enquiries` |
| Customer | `GET, POST /bookings`; `POST /bookings/:id/cancel`; `POST /reviews`; `PATCH, DELETE /reviews/:id`; `PUT, DELETE /projects/:id/rating`; `POST /projects/:id/comments`; `DELETE /project-comments/:id`; `GET, POST /requests`; `POST /requests/:id/entries`, `/requests/:id/accept`, `/requests/:id/withdraw`; `GET /my/enquiries`; `GET, POST /chat/messages`; `POST /chat/read`; `GET /notifications`; `POST /notifications/read`; `DELETE /notifications/:id` |
| Owner (`/admin`) | `projects`, `portfolio` (media), `promos`, `session-types`, `slots`, `bookings`, `enquiries`: list, create, update, delete. `reviews`, `comments`: list, update, delete. `project-ratings`: list, delete. `requests`: list, create (price offer on a booking), delete; `requests/:id/entries`, `/accept`, `/decline`. Also `enquiries/:id/replies`, `enquiry-replies/:id`, `chats`, `chats/:id/messages`, `chats/:id/read`, `messages/:id`, `users`, `settings`, `analytics`, `media/status`, `media/sign`, `media/resolve` |

Socket.IO (token in `auth.token`): clients send `chat:send`, `chat:read`, `chat:typing`, `presence:get`;
the server sends `chat:message`, `chat:updated`, `chat:deleted`, `chat:read`, `chat:typing`, `presence`, `notification`.

## Tests

```bash
cd server && npm test                                         # uses a temporary SQLite database
TEST_DATABASE_URL=postgres://user:pass@localhost:5432/studio_test npm test   # PostgreSQL; this WIPES that database
```

## Decisions and limits

- **Sign-in tokens** are JWTs kept in `localStorage`, because the front end and API are on different domains, where
  cookies are often blocked. A script injection could read them, so the hosted front end sends a Content Security Policy.
  Tokens last 7 days (owner: 8 hours); signing out or changing a password ends all of that user's sessions.
  If you put both on one domain, consider moving to HttpOnly cookies.
- **No two-factor sign-in or email verification.** Add two-factor for the owner if the site holds sensitive client data.
- **Payments** are not included. Prices are shown, and "value" in analytics means confirmed and completed bookings, not money received.
- **Reviews**: the owner can approve, reject, reply, delete, or edit the text (publicly labelled). They cannot create reviews or change star ratings.
- **One server instance**: live chat and rate limits are held in memory. To run several, add the Socket.IO Redis adapter and a shared rate-limit store.
- **Database changes**: startup creates missing tables, and `server/src/services/upgrade.js` upgrades a database from the earlier
  version (each old photo or video becomes its own project and keeps its comments; the old `Comments` table is left untouched).
  Back up first. Add migrations before changing the models again on a live site.
- **MySQL**: install `mysql2` and use a `mysql://` URL. This has not been tested.
- **Search engines**: pages set their own titles and descriptions, but are rendered in the browser. For richer link previews, add pre-rendering.
- **Times** are shown in each visitor's time zone. The owner creates availability in their device's time zone. Email times are in UTC.
- **Scale**: dashboard lists show the latest 500 records, and analytics are calculated in memory.
- **Analytics and privacy**: page views store a daily one-way visitor code, not IP addresses. Publish a privacy notice that suits where you operate.
  "Daily visitors, summed" counts a returning person once for each day.
- **Backups**: turn on your database host's backups.

## Prices, payments and invoices

- **Prices and booking** (`/booking`) is public. Visitors see every package, extras and the booking policy. Customers sign in to book and pay; anyone can book on WhatsApp or send a quick request.
- The price list from the studio's price sheet is loaded automatically the first time the server starts (only if there are no packages yet). Edit it in **Dashboard, Packages and prices**.
- A 50% deposit (change it in Site content, Payments) secures a date; the balance is paid before delivery. Every booking has an invoice at `/invoice/<id>`; negotiated prices become the invoice total.
- **Bank transfer** works with no setup beyond your bank details (Site content, Payments). Customers report the transfer and you confirm it in **Dashboard, Payments**.
- **Online payment (Paystack)** switches on when you add `PAYSTACK_SECRET_KEY` to the server settings. In Paystack, set the webhook to `https://YOUR-API/api/payments/paystack/webhook`.
- **Reviews from messages**, **Prints** (print extras with a price appear on `/prints`), the **Lagos** page and seasonal packages are all managed from the dashboard.

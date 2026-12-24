# Roam50 — Custom SMTP & Auth Email Rate Limit Cutover Runbook

> **Prepared by:** Halcyon Shadow (Nora Northstar, Tariq Tradeoff, Zack Zeroday, Raza Rollback)  
> **Target App:** `https://roam50.furqan.one` · **Supabase Project:** `jthfiufjzrwqeiwexxnb`  
> **Vercel Project:** `roam50` (`prj_5mF0tmiP0jgMqWC9at3UWsSVznRP`) · **DNS Provider:** Spaceship (`furqan.one`)  
> **Cutover Time:** ~10 minutes · **Rollback Time:** `<60 seconds`

---

## 1. Why `mail.furqan.one`? (Architectural & Security Summary)
- **Built-in Supabase SMTP cap:** Hard limit of **2 emails/hour project-wide** (cannot be raised without Custom SMTP).
- **Avoids CNAME collision:** `roam50.furqan.one` already has a `CNAME` record pointing to Vercel (`7f22db70a58920ba.vercel-dns-017.com`). Per RFC 1034/2181, `MX`/`TXT` mail records cannot coexist on a CNAME node.
- **Root domain isolation:** Using sibling subdomain **`mail.furqan.one`** (`Roam50 <noreply@mail.furqan.one>`) leaves root `furqan.one` email/DNS untouched.
- **Zero secrets in code:** The SMTP API key is stored **only** in Supabase Auth SMTP Settings — never in Git, `.env*`, or Vercel `VITE_*` variables. `vercel.json` CSP needs zero changes.

---

## 2. Default Path: Resend + Spaceship DNS + Supabase (~10 min)

*(Free tier: **100 emails/day**, **3,000/month**. Prefer 300/day free? See Section 3 for Brevo.)*

### Step 2.1 — Resend: Add `mail.furqan.one` & Create Scoped API Key (2 min)
1. Sign in to **Resend** → <https://resend.com/domains> → **Add Domain**.
2. Enter domain: **`mail.furqan.one`** (Region: **`us-east-1`** to match Supabase `us-east-1` & Vercel `iad1`).
3. Leave the DNS records screen open for Step 2.2.
4. Open <https://resend.com/api-keys> → **Create API Key**:
   - **Name:** `roam50-supabase-auth-smtp`
   - **Permission:** **`Sending access`** *(least privilege — do NOT select Full access)*
   - **Domain:** **`mail.furqan.one`** *(restricted strictly to this subdomain)*
5. Copy the generated `re_...` key once and keep it only for Step 2.4 (never commit to Git or Vercel).

### Step 2.2 — Spaceship DNS: Add Records for `mail.furqan.one` (3 min)
Open **Spaceship** → **Domain Manager** → **`furqan.one`** → **Advanced DNS** → **Custom records**.

> **CRITICAL SPACESHIP WARNING:** Spaceship **auto-appends `.furqan.one`** to the **Host** field.  
> Enter **ONLY the relative Host label** below — never include `.furqan.one` (otherwise you create broken records like `send.mail.furqan.one.furqan.one`).

| Type | Spaceship Host (relative only) | Resolves To | Value / Content | Priority | TTL |
|---|---|---|---|---|---|
| `TXT` | `resend._domainkey.mail` | `resend._domainkey.mail.furqan.one` | Exact DKIM `p=...` string from Resend | — | Auto / 300s |
| `MX` | `send.mail` | `send.mail.furqan.one` | Exact region host from Resend (e.g., `feedback-smtp.us-east-1.amazonses.com`) | `10` | Auto / 300s |
| `TXT` | `send.mail` | `send.mail.furqan.one` | `v=spf1 include:amazonses.com ~all` *(copy exact value from Resend)* | — | Auto / 300s |
| `TXT` | `_dmarc.mail` | `_dmarc.mail.furqan.one` | `v=DMARC1; p=none; sp=none; adkim=r; aspf=r;` | — | Auto / 300s |

> **Security Note (`aspf=r`):** Resend sends `From: noreply@mail.furqan.one` with envelope `send.mail.furqan.one`. Keeping `aspf=r` (relaxed alignment) is required so SPF alignment passes cleanly.

### Step 2.3 — Verify DNS Propagation Before Touching Supabase (1 min)
Run in **Windows PowerShell**:

```powershell
Resolve-DnsName -Name "resend._domainkey.mail.furqan.one" -Type TXT -Server 1.1.1.1 | Select-Object Name, Strings
Resolve-DnsName -Name "send.mail.furqan.one" -Type MX -Server 1.1.1.1 | Select-Object Name, NameExchange, Preference
Resolve-DnsName -Name "send.mail.furqan.one" -Type TXT -Server 1.1.1.1 | Select-Object Name, Strings
Resolve-DnsName -Name "_dmarc.mail.furqan.one" -Type TXT -Server 1.1.1.1 | Select-Object Name, Strings
```

Back in Resend (<https://resend.com/domains>), click **Verify DNS Records** and confirm `mail.furqan.one` is **Verified** (green).

### Step 2.4 — Supabase Dashboard Cutover (`jthfiufjzrwqeiwexxnb`) (3 min)

#### A. Configure Custom SMTP
Open: <https://supabase.com/dashboard/project/jthfiufjzrwqeiwexxnb/auth/smtp>

| Field | Exact Value |
|---|---|
| **Enable Custom SMTP** | **ON** |
| **Sender email** | `noreply@mail.furqan.one` |
| **Sender name** | `Roam50` |
| **Host** | `smtp.resend.com` *(hostname only, no `smtp://`)* |
| **Port number** | `465` *(implicit SSL/TLS from byte 0)* |
| **Minimum interval per user** | `60` *(seconds — matches Roam50 UI cooldown)* |
| **Username** | `resend` |
| **Password** | `<your scoped re_... API key>` |

Click **Save**.

#### B. Set Email & OTP Rate Limits
Open: <https://supabase.com/dashboard/project/jthfiufjzrwqeiwexxnb/auth/rate-limits>

| Setting | Target Value | Security & Quota Guidance (Zack Zeroday) |
|---|---|---|
| **Rate limit for sending emails** (`Emails sent per hour`) | **`50`** *(your requested target)* | **Heads-up for Resend Free (100/day):** Without CAPTCHA, `50/hr` allows a single abuser to drain 100/day in ~2 hours. Zack recommends **`25/hr`** while on Resend Free without Turnstile (or keep **`50/hr`** if using **Brevo 300/day**, **Resend Pro**, or after enabling **Cloudflare Turnstile**). |
| **Rate limit for sign-ups / OTP / magic links per IP** (`rate_limit_otp`) | **`10`** / 5 minutes | Cuts single-IP email-spray velocity 3× while comfortably allowing 2–3 family members on shared Wi-Fi. |

Click **Save**.

#### C. Verify Auth URL Allowlist (Critical Security Check)
Open: <https://supabase.com/dashboard/project/jthfiufjzrwqeiwexxnb/auth/url-configuration>
- **Site URL:** `https://roam50.furqan.one`
- **Additional Redirect URLs (exact matches ONLY):**
  - `https://roam50.furqan.one`
  - `https://roam50.furqan.one/`
  - `http://localhost:5173` *(local dev only)*
- **NEVER add `*.vercel.app` or `roam50-*.vercel.app`:** Roam50 uses `flowType: 'implicit'` (`#access_token=` in redirect URL); wildcard Vercel redirects allow 1-click account takeover from untrusted `*.vercel.app` subdomains.

---

## 3. Runner-Up Path: Brevo (300 emails/day free)
Use Brevo if you want `50/hr` headroom with **300/day** free (6 full burst hours/day) or already have a Brevo account:
1. In Brevo (**Senders, Domains & IPs → Domains**), add `mail.furqan.one`, enter Brevo's DKIM + verification + `_dmarc.mail` records in Spaceship using relative host labels (no `.furqan.one`), and verify.
2. In Brevo (**SMTP & API → SMTP**), generate a dedicated **SMTP Key**.
3. In Supabase (`.../auth/smtp`): Host `smtp-relay.brevo.com`, Port `587`, Username `<Brevo SMTP login email>`, Password `<Brevo SMTP Key>`, Sender `noreply@mail.furqan.one`, Name `Roam50`, Min interval `60`.
4. In Supabase (`.../auth/rate-limits`): Set **Emails sent per hour** to **`50`** and **OTP per IP** to **`10` / 5 min**.

---

## 4. Post-Cutover Verification Checklist (2 min)
- [ ] **3-Email Throughput Test:** Trigger 3 auth emails within 5 minutes on `https://roam50.furqan.one` (using 3 Gmail `+` aliases like `yourname+t1@gmail.com`, `+t2`, `+t3`, or waiting `>60s` between same-address sends). All 3 must succeed with **no `429` error**.
- [ ] **Gmail Auth Headers:** Open a received email in Gmail → **⋮** → **Show original** → confirm **`SPF: PASS`**, **`DKIM: PASS`**, **`DMARC: PASS`**.
- [ ] **Provider Log:** Confirm **Delivered** in Resend (<https://resend.com/emails>) or Brevo from `Roam50 <noreply@mail.furqan.one>`.
- [ ] **Supabase `auth_logs` Check:** Run in <https://supabase.com/dashboard/project/jthfiufjzrwqeiwexxnb/logs/explorer>:

```sql
select
  timestamp,
  log_attributes['status'] as status,
  log_attributes['path'] as path,
  log_attributes['error_code'] as error_code,
  log_attributes['error'] as error
from logs
where source = 'auth_logs'
  and log_attributes['path'] in ('/signup', '/recover', '/otp', '/magiclink', '/resend')
order by timestamp desc
limit 20;
```

---

## 5. Instant Rollback (<60 seconds) & Day-14 Follow-Up
- **Rollback SMTP:** Open <https://supabase.com/dashboard/project/jthfiufjzrwqeiwexxnb/auth/smtp> → toggle **Enable Custom SMTP → OFF** → **Save** (immediately reverts to built-in SMTP without any code deploy).
- **Day-14 DMARC Tightening:** After 14 days of clean deliveries (zero legitimate SPF/DKIM failures), update Spaceship TXT `_dmarc.mail` to:
  `v=DMARC1; p=quarantine; pct=100; adkim=r; aspf=r;`
- **Optional v1.1 (if Gmail link scanners still cause >5% `otp_expired`):** Switch the Supabase Magic Link email template to 6-digit `{{ .Token }}` only (removing `{{ .ConfirmationURL }}`) and add a 6-digit code input on the Check Your Inbox card.

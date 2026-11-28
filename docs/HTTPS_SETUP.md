# HTTPS Setup Guide for Klarecht

## Why HTTPS?
- Required for PWA features (service workers, install prompts)
- Required for WebGPU (some browsers require secure context)
- Prevents MITM attacks on model downloads
- Builds user trust

## Development (localhost)
Next.js dev server uses HTTP by default. For local HTTPS:

```bash
# Generate self-signed cert
openssl req -x509 -newkey rsa:2048 -keyout key.pem -out cert.pem -days 365 -nodes

# Start with HTTPS
next dev --experimental-https --experimental-https-key ./key.pem --experimental-https-cert ./cert.pem
```

## Production Options

### Option 1: Reverse Proxy (Recommended)
Use Nginx or Caddy as a reverse proxy with Let's Encrypt:

```nginx
# /etc/nginx/sites-available/klarecht
server {
    listen 443 ssl http2;
    server_name klarecht.example.com;

    ssl_certificate /etc/letsencrypt/live/klarecht.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/klarecht.example.com/privkey.pem;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}
```

### Option 2: Caddy (Simplest)
```caddyfile
# Caddyfile
klarecht.example.com {
    reverse_proxy localhost:3000
}
```
Caddy auto-provisions Let's Encrypt certificates.

### Option 3: Cloudflare Tunnel
```bash
# Install cloudflared
cloudflared tunnel create klarecht
cloudflared tunnel route dns klarecht klarecht.example.com
cloudflared tunnel run klarecht
```

## Security Headers (Already Configured)
The `next.config.ts` already includes:
- `Strict-Transport-Security` (HSTS, 2 years)
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin`
- `Content-Security-Policy` (restrictive)
- `Permissions-Policy` (camera, mic, geo disabled)

## For Desktop App (Tauri)
When bundled as a desktop app, HTTPS is not needed — the app runs on `localhost` via the WebView. The CSP headers still apply.
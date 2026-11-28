# Code Signing Guide for Klarecht

## Why Code Signing?
Windows SmartScreen warns users about unsigned executables. Code signing builds trust and prevents "Unknown Publisher" warnings.

## Prerequisites
1. **Code signing certificate** — purchase from a CA (DigiCert, Sectigo, etc.) or use a self-signed cert for testing
2. **signtool.exe** — included with Windows SDK
3. **Installer** — NSIS or Inno Setup for creating the installer

## Certificate Types

### Standard Code Signing Certificate (~$200-400/year)
- Validates organization identity
- SmartScreen reputation builds over time
- Good for most applications

### EV (Extended Validation) Certificate (~$400-800/year)
- Immediate SmartScreen trust (no reputation period)
- Requires hardware token (USB)
- Recommended for production

## Signing Process

### 1. Install Windows SDK
```bash
# Download from https://developer.microsoft.com/en-us/windows/downloads/windows-sdk/
# Or via winget:
winget install Microsoft.WindowsSDK
```

### 2. Sign the executable
```bash
signtool sign /a /tr http://timestamp.digicert.com /td sha256 /fd sha256 Klarecht.exe
```

### 3. Sign the installer
```bash
signtool sign /a /tr http://timestamp.digicert.com /td sha256 /fd sha256 Klarecht-Setup.exe
```

### 4. Verify signature
```bash
signtool verify /pa Klarecht.exe
```

## CI/CD Integration

### GitHub Actions
```yaml
- name: Sign executable
  run: |
    signtool sign /f ${{ secrets.CERT_PATH }} /p ${{ secrets.CERT_PASSWORD }} /tr http://timestamp.digicert.com /td sha256 /fd sha256 Klarecht.exe
```

### Environment Variables
- `CERT_PATH` — path to .pfx certificate file
- `CERT_PASSWORD` — certificate password
- Never commit certificates to the repository

## Self-Signed (Development Only)
```bash
# Create self-signed cert
New-SelfSignedCertificate -Type CodeSigningCert -Subject "CN=Klarecht Dev" -CertStoreLocation Cert:\CurrentUser\My

# Sign with self-signed cert (will still show SmartScreen warning)
signtool sign /a /tr http://timestamp.digicert.com /td sha256 /fd sha256 Klarecht.exe
```

## Recommended for Klarecht
1. Start with **self-signed** for development/testing
2. Purchase **Standard** certificate for initial release
3. Upgrade to **EV** certificate once revenue justifies it
4. Use **GitHub Actions** for automated signing in CI/CD
5. Store certificate in GitHub Secrets, never in the repo
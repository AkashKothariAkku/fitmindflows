"""Email + SMS senders. Fall back to console logging when not configured."""
import logging
from email.message import EmailMessage

import httpx

from app.core.config import settings

log = logging.getLogger("app.notify")


def smtp_configured() -> bool:
    """Host set, and either full credentials or no username at all (unauthenticated relay / local sink)."""
    return bool(settings.smtp_host and (settings.smtp_password or not settings.smtp_user))


async def send_email(to: str, subject: str, body: str, html: str | None = None) -> bool:
    if not smtp_configured():
        log.info("[EMAIL console] to=%s subject=%s\n%s", to, subject, body)
        return False
    try:
        import aiosmtplib

        msg = EmailMessage()
        msg["From"] = settings.email_from
        msg["To"] = to
        msg["Subject"] = subject
        msg.set_content(body)
        if html:
            msg.add_alternative(html, subtype="html")
        await aiosmtplib.send(
            msg,
            hostname=settings.smtp_host,
            port=settings.smtp_port,
            username=settings.smtp_user or None,
            password=settings.smtp_password or None,
            start_tls=settings.smtp_starttls and not settings.smtp_ssl,
            use_tls=settings.smtp_ssl,
            timeout=15,
        )
        return True
    except Exception as e:  # noqa: BLE001
        log.error("email send failed: %s", e)
        return False


async def send_sms(phone: str, text: str, otp: str | None = None) -> bool:
    """Deliver an SMS. True only when the provider accepted it (or SMS_PROVIDER=console, which just logs).
    A selected-but-unconfigured or failing provider returns False; callers must not pretend it was delivered."""
    provider = settings.sms_provider
    try:
        if provider == "msg91":
            if not (settings.msg91_auth_key and settings.msg91_template_id):
                log.error("SMS_PROVIDER=msg91 but MSG91_AUTH_KEY / MSG91_TEMPLATE_ID are not set")
                return False
            async with httpx.AsyncClient(timeout=10) as c:
                r = await c.post(
                    f"{settings.msg91_api_base.rstrip('/')}/flow/",
                    headers={"authkey": settings.msg91_auth_key},
                    json={"template_id": settings.msg91_template_id, "recipients": [{"mobiles": phone.lstrip("+"), "otp": otp or text}]},
                )
            # MSG91 reports many failures as HTTP 200 with {"type": "error"}
            ok = r.is_success
            try:
                ok = ok and r.json().get("type") != "error"
            except ValueError:
                pass
            if not ok:
                log.error("msg91 send failed: %s %s", r.status_code, r.text[:200])
            return ok
        if provider == "twilio":
            if not (settings.twilio_account_sid and settings.twilio_auth_token and settings.twilio_from):
                log.error("SMS_PROVIDER=twilio but TWILIO_ACCOUNT_SID / AUTH_TOKEN / FROM are not set")
                return False
            async with httpx.AsyncClient(timeout=10) as c:
                r = await c.post(
                    f"{settings.twilio_api_base.rstrip('/')}/Accounts/{settings.twilio_account_sid}/Messages.json",
                    auth=(settings.twilio_account_sid, settings.twilio_auth_token),
                    data={"To": phone, "From": settings.twilio_from, "Body": text},
                )
            if not r.is_success:
                log.error("twilio send failed: %s %s", r.status_code, r.text[:200])
            return r.is_success
    except Exception as e:  # noqa: BLE001
        log.error("sms send failed: %s", e.__class__.__name__)
        return False
    if provider != "console":
        log.error("unknown SMS_PROVIDER %r", provider)
        return False
    log.warning("[SMS console] to=%s message=%s", phone, text)
    return True

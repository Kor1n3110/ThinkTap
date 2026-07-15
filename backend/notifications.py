from __future__ import annotations

import json
import smtplib
import ssl
from email.message import EmailMessage
from urllib.request import Request, urlopen

from config import Settings, settings


def _email_message(recipient: str, code: str, config: Settings) -> EmailMessage:
    message = EmailMessage()
    message["Subject"] = "Код восстановления ThinkTap"
    message["From"] = config.smtp_from_email
    message["To"] = recipient
    message.set_content(
        "Вы запросили восстановление пароля ThinkTap.\n\n"
        f"Код подтверждения: {code}\n\n"
        "Код действует 10 минут. Если вы не запрашивали восстановление, "
        "просто проигнорируйте это сообщение."
    )
    return message


def send_email_reset_code(recipient: str, code: str, config: Settings = settings) -> bool:
    if not config.smtp_host or not config.smtp_from_email:
        return False
    message = _email_message(recipient, code, config)
    smtp_class = smtplib.SMTP_SSL if config.smtp_use_ssl else smtplib.SMTP
    kwargs: dict[str, object] = {"timeout": config.notification_timeout}
    if config.smtp_use_ssl:
        kwargs["context"] = ssl.create_default_context()
    with smtp_class(config.smtp_host, config.smtp_port, **kwargs) as client:
        client.ehlo()
        if config.smtp_use_tls:
            client.starttls(context=ssl.create_default_context())
            client.ehlo()
        if config.smtp_username:
            client.login(config.smtp_username, config.smtp_password)
        client.send_message(message)
    return True


def send_sms_reset_code(recipient: str, code: str, config: Settings = settings) -> bool:
    if not config.sms_webhook_url:
        return False
    payload = json.dumps({
        "to": recipient,
        "sender": config.sms_sender,
        "message": f"ThinkTap: код восстановления {code}. Действует 10 минут.",
    }).encode("utf-8")
    headers = {"Content-Type": "application/json", "Accept": "application/json"}
    if config.sms_api_key:
        headers["Authorization"] = f"Bearer {config.sms_api_key}"
    request = Request(config.sms_webhook_url, data=payload, headers=headers, method="POST")
    with urlopen(request, timeout=config.notification_timeout) as response:
        if not 200 <= response.status < 300:
            raise RuntimeError(f"SMS provider returned HTTP {response.status}")
    return True


def send_reset_code(identity: str, identity_type: str, code: str, config: Settings = settings) -> bool:
    if identity_type == "email":
        return send_email_reset_code(identity, code, config)
    if identity_type == "phone":
        return send_sms_reset_code(identity, code, config)
    raise ValueError("Unsupported recovery identity type")

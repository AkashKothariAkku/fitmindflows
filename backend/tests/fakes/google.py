"""Google ID-token test kit: RSA keypair, self-signed x509 cert served in the v1 `certs` format, and a token minter."""
import datetime as dt
import time

import jwt
from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from cryptography.x509.oid import NameOID
from fastapi import FastAPI

from tests.fakes.server import LiveServer


class FakeGoogle:
    def __init__(self, kid="test-kid-1"):
        self.kid = kid
        self.key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        self.other_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)  # an attacker's key, never published
        name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "fake.googleapis.test")])
        now = dt.datetime.now(dt.UTC)
        cert = (
            x509.CertificateBuilder().subject_name(name).issuer_name(name).public_key(self.key.public_key())
            .serial_number(x509.random_serial_number()).not_valid_before(now - dt.timedelta(days=1))
            .not_valid_after(now + dt.timedelta(days=30)).sign(self.key, hashes.SHA256())
        )
        self.cert_pem = cert.public_bytes(serialization.Encoding.PEM).decode()
        self.cert_fetches = 0
        app = FastAPI()
        me = self

        @app.get("/oauth2/v1/certs")
        async def certs():
            me.cert_fetches += 1
            return {me.kid: me.cert_pem}

        self.live = LiveServer(app)

    @property
    def certs_url(self) -> str:
        return f"{self.live.url}/oauth2/v1/certs"

    def start(self):
        self.live.start()
        return self

    def stop(self):
        self.live.stop()

    def token(self, aud: str, *, email="google.user@example.com", email_verified=True, iss="https://accounts.google.com",
              exp_in=3600, sub="1098765432109876543210", name="Gina Google", kid=None, signer="good", extra: dict | None = None) -> str:
        now = int(time.time())
        claims = {
            "iss": iss, "aud": aud, "sub": sub, "azp": aud, "email": email, "email_verified": email_verified, "name": name,
            "picture": "https://lh3.googleusercontent.com/a/fake", "iat": now - 5, "exp": now + exp_in, **(extra or {}),
        }
        key = self.key if signer == "good" else self.other_key
        pem = key.private_bytes(serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption())
        return jwt.encode(claims, pem, algorithm="RS256", headers={"kid": kid or self.kid})

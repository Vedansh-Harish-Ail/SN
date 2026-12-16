import uuid
import boto3
from botocore.config import Config as BotoConfig
from fastapi import HTTPException, status

from app.core.config import Settings, get_settings


class B2StorageService:
    """Private Backblaze B2 object storage wrapper using S3-compatible presigned URLs."""

    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or get_settings()

    def _get_client(self):
        if (
            not self.settings.b2_endpoint_url
            or not self.settings.b2_key_id
            or not self.settings.b2_application_key
        ):
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Object storage is not configured.",
            )
        return boto3.client(
            "s3",
            endpoint_url=self.settings.b2_endpoint_url,
            aws_access_key_id=self.settings.b2_key_id,
            aws_secret_access_key=self.settings.b2_application_key,
            region_name=self.settings.b2_region,
            config=BotoConfig(signature_version="s3v4"),
        )

    @staticmethod
    def generate_object_key(family_id: uuid.UUID, extension: str) -> str:
        """Generate a random, non-guessable B2 object key scoped to the family."""
        return f"families/{family_id}/docs/{uuid.uuid4()}{extension}"

    def upload_bytes(self, object_key: str, data: bytes, content_type: str) -> None:
        client = self._get_client()
        client.put_object(
            Bucket=self.settings.b2_bucket_name,
            Key=object_key,
            Body=data,
            ContentType=content_type,
        )

    def create_presigned_download_url(
        self, object_key: str, filename: str, expires_in: int | None = None
    ) -> str:
        client = self._get_client()
        ttl = expires_in or self.settings.b2_presigned_url_expiry_seconds
        safe_header_name = filename.replace('"', "").replace(";", "_")
        return client.generate_presigned_url(
            "get_object",
            Params={
                "Bucket": self.settings.b2_bucket_name,
                "Key": object_key,
                "ResponseContentDisposition": f'inline; filename="{safe_header_name}"',
            },
            ExpiresIn=ttl,
        )

    def delete_object(self, object_key: str) -> None:
        client = self._get_client()
        client.delete_object(Bucket=self.settings.b2_bucket_name, Key=object_key)


def get_storage_service() -> B2StorageService:
    """FastAPI dependency returning the Backblaze B2 storage service."""
    return B2StorageService()

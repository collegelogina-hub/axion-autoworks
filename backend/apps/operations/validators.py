from django.core.exceptions import ValidationError
from PIL import Image


ALLOWED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024  # 5 MB


def validate_image_file(file_obj):
    if not file_obj:
        return
    if getattr(file_obj, "size", 0) > MAX_IMAGE_SIZE_BYTES:
        raise ValidationError("Image file size must not exceed 5 MB.")
    name = getattr(file_obj, "name", "").lower()
    if not any(name.endswith(ext) for ext in ALLOWED_IMAGE_EXTENSIONS):
        raise ValidationError("Only JPG, JPEG, PNG, and WEBP images are allowed.")
    try:
        pos = file_obj.tell()
        img = Image.open(file_obj)
        img.verify()
        file_obj.seek(pos)
    except Exception:
        raise ValidationError("Uploaded file is not a valid image.")

from homework.validators import MB, validate_upload

PHOTO_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp"}
MAX_PHOTO_SIZE = 5 * MB


def validate_photo(uploaded):
    """Raises a readable ValidationError for a wrong type, fake signature or > 5 MB."""
    return validate_upload(uploaded, extensions=PHOTO_EXTENSIONS, max_size=MAX_PHOTO_SIZE)


def replace_photo(user, uploaded):
    validate_photo(uploaded)
    if user.photo:
        user.photo.delete(save=False)
    user.photo = uploaded
    user.save(update_fields=["photo"])
    return user


def remove_photo(user):
    if user.photo:
        user.photo.delete(save=False)
        user.photo = None
        user.save(update_fields=["photo"])
    return user

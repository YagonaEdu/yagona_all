"""Copy legacy ``assignments`` vocabulary sets into ``vocab`` (idempotent, same UUIDs)."""


def copy_legacy_vocabulary(*, VocabularySet, VocabularyEntry, VocabList, VocabWord):
    copied = {"lists": 0, "words": 0}
    existing = set(VocabList.objects.values_list("id", flat=True))
    for source in VocabularySet.objects.select_related("teacher").iterator():
        if source.id in existing:
            continue
        VocabList.objects.create(
            id=source.id,
            tenant_id=source.tenant_id,
            course_id=source.course_id,
            group_id=source.group_id,
            title=source.title,
            level=(source.topic or "")[:40],
            description=source.description or "",
            is_published=source.status == "published",
            created_by_id=source.teacher.user_id,
        )
        copied["lists"] += 1

    existing = set(VocabWord.objects.values_list("id", flat=True))
    for source in VocabularyEntry.objects.iterator():
        if source.id in existing:
            continue
        example = source.example or ""
        if source.definition:
            example = f"{source.definition}\n{example}".strip()
        VocabWord.objects.create(
            id=source.id,
            tenant_id=source.tenant_id,
            list_id=source.vocabulary_set_id,
            term=source.word,
            translation=source.translation,
            transcription=source.pronunciation or "",
            example=example,
            part_of_speech=source.part_of_speech or "",
            order=source.position,
        )
        copied["words"] += 1
    return copied

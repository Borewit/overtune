import type { TagPatch } from 'music-metadata';

type NativeTags = NonNullable<TagPatch['native']>;
type NativeValue = NativeTags[string];

/** Preserve v2.4 frames directly; normalize supported legacy metadata before upgrading it. */
export async function writeMp3Tags(filePath: string, patch: TagPatch): Promise<void> {
  const { parseFile, updateFile } = await import('music-metadata');
  const metadata = await parseFile(filePath);
  if (metadata.format.tagTypes?.includes('ID3v2.4')) {
    await updateFile(filePath, patch);
    return;
  }

  // Custom text frames have no common equivalent; an edited artist list replaces its own frame.
  const edited = [patch.artists !== undefined && 'TXXX:ARTISTS', patch.albumArtists !== undefined && 'TXXX:ALBUMARTISTS'];
  const native: Record<string, NativeValue> = {};
  for (const [group, tags] of Object.entries(metadata.native)) {
    if (!group.startsWith('ID3v2')) continue;
    for (const tag of tags) {
      if (tag.id === 'CHAP' || tag.id === 'CTOC') {
        throw new Error('Legacy MP3 chapter tags cannot yet be safely converted. Catalog changes are saved.');
      }
      if (tag.id.startsWith('TXXX:') && !edited.includes(tag.id.toUpperCase())) {
        const previous = native[tag.id];
        native[tag.id] = (previous === undefined ? tag.value : [...(Array.isArray(previous) ? previous : [previous]), tag.value]) as NativeValue;
      }
    }
  }
  const common: TagPatch = { ...metadata.common };
  // An edited year replaces the date read from the legacy tag, and vice versa.
  if (patch.year !== undefined && patch.date === undefined) delete common.date;
  if (patch.date !== undefined && patch.year === undefined) delete common.year;
  await updateFile(filePath, { ...common, ...patch, native: { ...native, ...patch.native } }, { replaceId3: true });
}

/** Normalized (0..1) rectangle relative to an image's width and height. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type ArtworkKind = 'object' | 'depicted';

export interface Artwork {
  id: string;
  source: string;
  title: string;
  artist: string;
  year: number;
  dateDisplay: string;
  medium: string;
  classification: string;
  image: string;
  url: string;
  kind: ArtworkKind;
  detection: { score: number; box: Box; aspect: number };
}

/** The fields a cutout needs; full artworks and index previews both satisfy it. */
export type CutoutItem = Pick<Artwork, 'id' | 'title' | 'image' | 'detection'>;

export interface PhotoDetection {
  label: string | null;
  score: number;
  box: Box;
}

export type Filter = 'all' | ArtworkKind;

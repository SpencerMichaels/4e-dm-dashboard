/** Lightweight metadata layered on top of compendium entries (images, token crops) */
export interface CompendiumAnnotation {
  imageId?: string
  tokenImageId?: string
  tokenCrop?: { x: number; y: number; size: number }
  /** Which way the artwork faces (default right): the stage turns it toward the middle (@common/play-player). */
  facing?: import('./scene').Facing
}

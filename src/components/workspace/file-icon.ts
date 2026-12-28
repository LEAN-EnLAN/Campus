import {
  AudioLines,
  File,
  FileText,
  Film,
  Image,
  NotebookText,
  type LucideIcon,
} from 'lucide-react'

import { fileKind, type FileKind } from './editor/embed-source'

const ICONS: Partial<Record<FileKind, LucideIcon>> = {
  note: NotebookText,
  image: Image,
  pdf: FileText,
  audio: AudioLines,
  video: Film,
}

/** The picture of a file, by its name. */
export const fileIcon = (name: string): LucideIcon => ICONS[fileKind(name)] ?? File

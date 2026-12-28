import { CalendarPlus, Pencil, Share2, Trash2 } from 'lucide-react'

import { MoreMenu } from './more-menu'

/** The four things of `ItemRowActions`, said with words, where a row is narrow. */
export function ItemMoreMenu({
  title,
  onShare,
  onDownloadIcs,
  onEdit,
  onDelete,
  className,
}: {
  /** The item's title, for the accessible names. */
  title: string
  onShare?: () => void
  /** Leave it out when there is no date to export. */
  onDownloadIcs?: () => void
  onEdit?: () => void
  onDelete?: () => void
  className?: string
}) {
  return (
    <MoreMenu
      label={`Más acciones de ${title}`}
      className={className}
      actions={[
        ...(onEdit
          ? [{ label: 'Editar', name: `Editar ${title}`, icon: <Pencil />, onSelect: onEdit }]
          : []),
        ...(onShare
          ? [
              {
                label: 'Copiar para WhatsApp',
                name: `Copiar ${title} para WhatsApp`,
                icon: <Share2 />,
                onSelect: onShare,
              },
            ]
          : []),
        ...(onDownloadIcs
          ? [
              {
                label: 'Descargar .ics',
                name: `Descargar .ics de ${title}`,
                icon: <CalendarPlus />,
                onSelect: onDownloadIcs,
              },
            ]
          : []),
        ...(onDelete
          ? [
              {
                label: 'Eliminar',
                name: `Eliminar ${title}`,
                icon: <Trash2 />,
                onSelect: onDelete,
                danger: true,
              },
            ]
          : []),
      ]}
    />
  )
}

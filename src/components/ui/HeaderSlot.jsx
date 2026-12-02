import { createPortal } from 'react-dom'
import { useHeaderSlotEls } from './headerSlotContext'

// Render `children` di kanan atas judul halaman, sederet dengan tema/bahasa/
// lonceng; `meta` (opsional) di baris kecil di bawah deret itu.
// Sebelum Layout memasang elemen slot (render pertama), tidak merender apa-apa.
export default function HeaderSlot({ children, meta }) {
  const { actions, meta: metaEl } = useHeaderSlotEls()
  return <>
    {actions && children != null && createPortal(children, actions)}
    {metaEl && meta != null && createPortal(meta, metaEl)}
  </>
}

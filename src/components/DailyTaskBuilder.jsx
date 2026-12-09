// Penyusun "Tugas hari ini" di latar (tanpa tampilan). Dipasang di bawah
// GmvMaxProvider (Overview & halaman GMV Max) karena tab Iklan butuh video
// GMV Max. Murah bila daftarnya sudah ada: hanya satu query cek; mesin to-do
// lengkap baru dijalankan bila hari ini (WIB, 09–19) belum punya daftar.
// Halaman Next To-do menyusunnya sendiri — builder ini tak dipasang di sana.
import { useState, useEffect } from 'react'
import { useAuth } from '../contexts/AuthContext'
import { useTodoEngine } from '../pages/nexttodo/useTodoEngine'
import { loadMyDaily } from '../data/nextTodo'
import { jendelaBuka, wibNow } from '../utils/nextTodoDaily'

const CEK_MS = 10 * 60000

export default function DailyTaskBuilder() {
  const { user } = useAuth()
  const [need, setNeed] = useState(false)
  const [doneDay, setDoneDay] = useState('')
  useEffect(() => {
    if (!user?.id) return
    let alive = true
    const cek = () => {
      const day = wibNow().date
      if (!jendelaBuka() || doneDay === day) return
      loadMyDaily(day, user.id)
        .then(t => { if (!alive) return; if (t == null) setNeed(true); else setDoneDay(day) })
        .catch(() => { if (alive) setDoneDay(day) })   // 0071 belum dijalankan → berhenti mencoba hari ini
    }
    cek()
    const iv = setInterval(cek, CEK_MS)
    return () => { alive = false; clearInterval(iv) }
  }, [user?.id, doneDay])
  if (!need) return null
  return <Runner onDone={() => { setNeed(false); setDoneDay(wibNow().date) }} />
}

function Runner({ onDone }) {
  const { dailySaved } = useTodoEngine({ buildDaily: true })
  useEffect(() => { if (dailySaved) onDone() }, [dailySaved, onDone])
  return null
}

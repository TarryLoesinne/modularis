import { useState, useEffect, useRef } from 'react'
import * as XLSX from 'xlsx'
import { Capacitor } from '@capacitor/core'
import { App as CapApp } from '@capacitor/app'
import { Filesystem, Directory } from '@capacitor/filesystem'
import { Share } from '@capacitor/share'
import { StatusBar, Style } from '@capacitor/status-bar'

// ─── Palette ──────────────────────────────────────────────────────────────────
// Paleta: #595A94 (índigo) · #9EB5E7 (azul claro) · #CD5E2A (laranja) · #E49F65 (areia)
const NAVY   = '#595A94'   // cor principal (cabeçalho, botões)
const TEAL   = '#CD5E2A'   // cor de destaque (ações, foco)
const SKY    = '#9EB5E7'
const SAND   = '#E49F65'
const OK     = '#44609F'   // estado "salvo / presente / concluído"
const OK_BG  = '#EAF0FB'
const WARN   = '#AD4A1A'   // estado "ausente / atenção"
const WARN_BG = '#FBEBE2'
const WARN_SOFT = '#E49F65'
const BG     = '#F6F7FC'
const BORDER = '#DCE3F4'
const MUTED  = '#6E70A0'
const TEXT   = '#25264A'
const WHITE  = '#FFFFFF'

const RATING_META = [
  { value: 1, label: 'Insatisfatório',     color: '#AD4A1A', bg: '#FBEBE2', border: '#CD5E2A' },
  { value: 2, label: 'Em desenvolvimento', color: '#9E5819', bg: '#FCF0E4', border: '#E49F65' },
  { value: 3, label: 'Competente',         color: '#44609F', bg: '#EAF0FB', border: '#9EB5E7' },
  { value: 4, label: 'Proficiente',        color: '#4C5FA3', bg: '#E6ECFA', border: '#7F93D1' },
  { value: 5, label: 'Excelente',          color: '#4B4C80', bg: '#E8E8F3', border: '#595A94' },
]

// ─── Types ────────────────────────────────────────────────────────────────────
type Student = { id: number; name: string; email: string; turma: string; grupo: string; initials: string }
type Skill   = { id: string; label: string; description: string }
type Eval    = { ratings: Record<string, number>; comments: string; savedAt?: string }
type Attendance = Record<number, Record<string, boolean>>
type Activity = { id: string; name: string; description: string }
type View    = 'evaluate' | 'report' | 'activities' | 'manage'
type MTab    = 'students' | 'criteria' | 'grades' | 'email' | 'account'
type GradeField  = { id: string; name: string; skillIds: string[] }
type GradeScheme = { id: string; name: string; max: 5 | 10; fields: GradeField[] }
type User = { id: string; name: string; username: string; salt: string; hash: string }

// ─── Helpers ──────────────────────────────────────────────────────────────────
const byName = (x: { name: string }, y: { name: string }) => x.name.localeCompare(y.name, 'pt-BR', { sensitivity: 'base' })
const cmpKey = (x: string, y: string) => x.localeCompare(y, 'pt-BR', { numeric: true, sensitivity: 'base' })
const rid = () => Math.random().toString(36).slice(2, 7)
// divide a lista em n partes o mais iguais possível (20 → 5 campos de 4; 20 → 7 campos: 3,3,3,3,3,3,2)
const distribute = (ids: string[], n: number): string[][] => {
  const base = Math.floor(ids.length / n), extra = ids.length % n
  let i = 0
  return Array.from({ length: n }, (_, f) => { const size = base + (f < extra ? 1 : 0); const part = ids.slice(i, i + size); i += size; return part })
}
const makeScheme = (name: string, n: number, ids: string[]): GradeScheme => ({
  id: `g_${Date.now()}_${rid()}`, name, max: 5,
  fields: distribute(ids, n).map((part, i) => ({ id: `f_${i}_${rid()}`, name: `Campo ${i + 1}`, skillIds: part })),
})
// nota de cada campo = média dos critérios avaliados do campo; nota final = média dos campos com nota
const computeScheme = (scheme: GradeScheme, ratings: Record<string, number>) => {
  const factor = scheme.max / 5
  const fields = scheme.fields.map(field => {
    const vals = field.skillIds.map(id => ratings[id]).filter(v => v > 0)
    return { field, value: vals.length ? (vals.reduce((x, y) => x + y, 0) / vals.length) * factor : null, rated: vals.length }
  })
  const done = fields.filter(f => f.value !== null)
  const final = done.length ? done.reduce((x, f) => x + (f.value as number), 0) / done.length : null
  return { fields, final, complete: fields.length > 0 && done.length === fields.length }
}
const fmtGrade = (v: number | null) => (v === null ? '—' : v.toFixed(1))
const makeInitials = (name: string) => {
  const p = name.trim().split(/\s+/)
  return (p[0]?.[0] ?? '').toUpperCase() + (p[p.length - 1]?.[0] ?? '').toUpperCase()
}

const getRatingMeta = (val: number) => RATING_META[Math.round(Math.max(1, Math.min(5, val))) - 1]

const getAverage = (ratings: Record<string, number>): number | null => {
  const vals = Object.values(ratings).filter(v => v > 0)
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null
}

const toDateInputValue = (date: Date) => {
  const offset = date.getTimezoneOffset()
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 10)
}

function usePersisted<T>(key: string, init: T, normalize?: (v: T) => T) {
  const [v, setV] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key)
      if (!raw) return init
      const parsed = JSON.parse(raw) as T
      return normalize ? normalize(parsed) : parsed
    } catch {
      return init
    }
  })
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(v)) } catch { /* armazenamento indisponível */ }
  }, [key, v])
  return [v, setV] as const
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const isEmail = (s?: string) => !!s && EMAIL_RE.test(s.trim())
const fmtDate = (iso: string) => (iso ? iso.split('-').reverse().join('/') : '…')

function useMobile() {
  const [mobile, setMobile] = useState(() => typeof window !== 'undefined' && window.innerWidth < 768)
  useEffect(() => {
    const h = () => setMobile(window.innerWidth < 768)
    window.addEventListener('resize', h)
    return () => window.removeEventListener('resize', h)
  }, [])
  return mobile
}

// ─── Initial data ─────────────────────────────────────────────────────────────
const INIT_STUDENTS: Student[] = [
  { id: 1, name: 'Ana Carolina Ferreira',  email: '', turma: 'MED-2025A', grupo: 'Grupo 1', initials: 'AC' },
  { id: 2, name: 'Bruno Henrique Santos',  email: '', turma: 'MED-2025A', grupo: 'Grupo 2', initials: 'BH' },
  { id: 3, name: 'Camila Rodrigues Lima',  email: '', turma: 'MED-2025B', grupo: 'Grupo 1', initials: 'CR' },
  { id: 4, name: 'Diego Martins Alves',    email: '', turma: 'MED-2025B', grupo: 'Grupo 1', initials: 'DM' },
  { id: 5, name: 'Elisa Gonçalves Torres', email: '', turma: 'MED-2025C', grupo: 'Grupo 2', initials: 'EG' },
  { id: 6, name: 'Felipe Costa Barbosa',   email: '', turma: 'MED-2025C', grupo: 'Grupo 2', initials: 'FC' },
  { id: 7, name: 'Gabriela Souza Neves',   email: '', turma: 'MED-2025A', grupo: 'Grupo 3', initials: 'GS' },
  { id: 8, name: 'Hugo Pereira Cardoso',   email: '', turma: 'MED-2025B', grupo: 'Grupo 3', initials: 'HP' },
]

const INIT_SKILLS: Skill[] = [
  { id: 'anamnese',     label: 'Anamnese',          description: 'Coleta estruturada da história clínica do paciente' },
  { id: 'exame',        label: 'Exame Físico',       description: 'Inspeção, palpação, percussão e ausculta' },
  { id: 'raciocinio',   label: 'Raciocínio Clínico', description: 'Formulação de hipóteses e plano diagnóstico' },
  { id: 'comunicacao',  label: 'Comunicação',         description: 'Relação médico-paciente e clareza informativa' },
  { id: 'procedimentos',label: 'Procedimentos',       description: 'Técnica e destreza em habilidades práticas' },
  { id: 'conduta',      label: 'Conduta Clínica',    description: 'Tomada de decisão e planejamento terapêutico' },
]

const DEFAULT_EMAIL_TEMPLATE = {
  subject: 'Seu relatório de avaliação — MedEval',
  body: `Olá, {primeiro_nome}.

Segue o seu relatório de avaliação no MedEval:

{notas}

Média geral: {media}

Frequência no período: {frequencia}

Observações e feedback:
{observacoes}

Atenciosamente,
{professor}`,
}

// ─── Sub-components ───────────────────────────────────────────────────────────
function Initials({ text, active }: { text: string; active?: boolean }) {
  return (
    <div style={{
      width: 36, height: 36, borderRadius: 9999, flexShrink: 0, display: 'flex',
      alignItems: 'center', justifyContent: 'center',
      backgroundColor: active ? '#DDE3F6' : '#EEF0F9',
      color: active ? NAVY : MUTED,
      fontFamily: 'JetBrains Mono, monospace', fontSize: 11, fontWeight: 700,
    }}>
      {text}
    </div>
  )
}

function GearIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 15.25A3.25 3.25 0 1 0 12 8.75a3.25 3.25 0 0 0 0 6.5Z" stroke="currentColor" strokeWidth="1.8" />
      <path d="M19.4 13.3a7.7 7.7 0 0 0 0-2.6l2-1.55-2-3.46-2.45.98a8.5 8.5 0 0 0-2.25-1.3L14.35 2h-4.7L9.3 5.37a8.5 8.5 0 0 0-2.25 1.3L4.6 5.69l-2 3.46 2 1.55a7.7 7.7 0 0 0 0 2.6l-2 1.55 2 3.46 2.45-.98a8.5 8.5 0 0 0 2.25 1.3L9.65 22h4.7l.35-3.37a8.5 8.5 0 0 0 2.25-1.3l2.45.98 2-3.46-2-1.55Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  )
}

const inputStyle = (focused?: boolean): React.CSSProperties => ({
  width: '100%', borderRadius: 8, padding: '9px 12px', fontSize: 14,
  fontFamily: 'Inter, system-ui, sans-serif', outline: 'none', boxSizing: 'border-box',
  border: `1.5px solid ${focused ? TEAL : BORDER}`,
})

// ─── App ──────────────────────────────────────────────────────────────────────
function Workspace({ user, onLogout, onChangePassword, onDeleteUser }: {
  user: User
  onLogout: () => void
  onChangePassword: (current: string, next: string) => Promise<string | null>
  onDeleteUser: (password: string) => Promise<string | null>
}) {
  const isMobile = useMobile()
  const k = (n: string) => `medeval:${user.id}:${n}`

  const [view,       setView]       = useState<View>('evaluate')
  const [gradeSchemes, setGradeSchemes] = usePersisted<GradeScheme[]>(k('gradeSchemes'), [])
  const [openActivities, setOpenActivities] = useState<Record<string, boolean>>({})
  const [pwCurrent, setPwCurrent] = useState('')
  const [pwNew, setPwNew] = useState('')
  const [delPw, setDelPw] = useState('')
  const [showDelete, setShowDelete] = useState(false)
  const [mTab,       setMTab]       = useState<MTab>('students')
  const [drawer,     setDrawer]     = useState(false)
  const [selectedId, setSelected]   = useState<number | null>(null)
  const [students,   setStudents]   = usePersisted<Student[]>(k('students'), INIT_STUDENTS, list => list.map(s => ({ ...s, email: s.email ?? '' })))
  const [skills,     setSkills]     = usePersisted<Skill[]>(k('skills'), INIT_SKILLS)
  const [evals,      setEvals]      = usePersisted<Record<number, Eval>>(k('evals'), {})
  const [drafts,     setDrafts]     = usePersisted<Record<number, Eval>>(k('drafts'), {})
  const [attendance, setAttendance] = usePersisted<Attendance>(k('attendance'), {})
  const [attendanceDate, setAttendanceDate] = useState(() => toDateInputValue(new Date()))
  const [reportDateTo, setReportDateTo] = useState(() => toDateInputValue(new Date()))
  const [reportDateFrom, setReportDateFrom] = useState(() => {
    const firstDay = new Date()
    firstDay.setDate(1)
    return toDateInputValue(firstDay)
  })

  // Manage – students
  const [addingStudent,    setAddingStudent]    = useState(false)
  const [editStudentId,    setEditStudentId]    = useState<number | null>(null)
  const [studentForm,      setStudentForm]      = useState({ name: '', email: '', turma: '', grupo: '' })
  const [editStudentForm,  setEditStudentForm]  = useState({ name: '', email: '', turma: '', grupo: '' })
  const [expandedTurmas,   setExpandedTurmas]   = useState<Record<string, boolean>>({})
  const [expandedGrupos,   setExpandedGrupos]   = useState<Record<string, boolean>>({})
  const [emailTemplate,    setEmailTemplate]    = usePersisted(k('emailTemplate'), DEFAULT_EMAIL_TEMPLATE)
  const [emailTemplateDraft, setEmailTemplateDraft] = useState(emailTemplate)
  const [reportExpandedTurmas, setReportExpandedTurmas] = useState<Record<string, boolean>>({})
  const [reportExpandedGrupos, setReportExpandedGrupos] = useState<Record<string, boolean>>({})

  // Activities
  const [activities, setActivities] = usePersisted<Activity[]>(k('activities'), [])
  const [activityForm, setActivityForm] = useState({ name: '', description: '' })
  const [addingActivity, setAddingActivity] = useState(false)
  const [activityCompletion, setActivityCompletion] = usePersisted<Record<string, Record<string, boolean>>>(k('activityDone'), {})

  // Manage – skills
  const [addingSkill,  setAddingSkill]  = useState(false)
  const [editSkillId,  setEditSkillId]  = useState<string | null>(null)
  const [skillForm,    setSkillForm]    = useState({ label: '', description: '' })
  const [editSkillForm,setEditSkillForm]= useState({ label: '', description: '' })

  const student    = students.find(s => s.id === selectedId)
  const draft      = selectedId !== null ? (drafts[selectedId] ?? { ratings: {}, comments: '' }) : { ratings: {}, comments: '' }
  const selectedAttendance = selectedId !== null ? attendance[selectedId]?.[attendanceDate] : undefined
  const ratedCount = Object.values(draft.ratings).filter(v => v > 0).length
  const savedEval  = selectedId !== null ? evals[selectedId] : undefined
  const draftAvg   = getAverage(draft.ratings)
  const turmas     = [...new Set(students.map(s => s.turma))]
  const grupos     = [...new Set(students.map(s => s.grupo))]
  const isEmailTemplateSaved =
    emailTemplate.subject === emailTemplateDraft.subject &&
    emailTemplate.body === emailTemplateDraft.body

  const isSaved = !!(savedEval &&
    JSON.stringify(savedEval.ratings) === JSON.stringify(draft.ratings) &&
    savedEval.comments === draft.comments)

  const classAvg = (() => {
    const avgs = students.filter(s => evals[s.id])
      .map(s => getAverage(evals[s.id].ratings)).filter((v): v is number => v !== null)
    return avgs.length ? avgs.reduce((a, b) => a + b, 0) / avgs.length : null
  })()

  const reportTree: Record<string, Record<string, Student[]>> = {}
  students.forEach(reportStudent => {
    if (!reportTree[reportStudent.turma]) reportTree[reportStudent.turma] = {}
    if (!reportTree[reportStudent.turma][reportStudent.grupo]) reportTree[reportStudent.turma][reportStudent.grupo] = []
    reportTree[reportStudent.turma][reportStudent.grupo].push(reportStudent)
  })
  Object.values(reportTree).forEach(g => Object.values(g).forEach(list => list.sort(byName)))

  const getAttendanceSummary = (studentId: number) => {
    const records = Object.entries(attendance[studentId] ?? {})
      .filter(([date]) => (!reportDateFrom || date >= reportDateFrom) && (!reportDateTo || date <= reportDateTo))
    const present = records.filter(([, status]) => status).length
    return {
      present,
      total: records.length,
      percentage: records.length ? (present / records.length) * 100 : null,
    }
  }

  // ── Aviso rápido (toast) ───────────────────────────────────────────────────
  const [toast, setToast] = useState<string | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const notify = (msg: string) => {
    setToast(msg)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToast(null), 3200)
  }

  // ── Android: barra de status e botão "voltar" ──────────────────────────────
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    StatusBar.setOverlaysWebView({ overlay: false }).catch(() => {})
    StatusBar.setBackgroundColor({ color: NAVY }).catch(() => {})
    StatusBar.setStyle({ style: Style.Dark }).catch(() => {})
  }, [])

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    const sub = CapApp.addListener('backButton', () => {
      if (drawer) setDrawer(false)
      else if (view !== 'evaluate') setView('evaluate')
      else CapApp.exitApp()
    })
    return () => { sub.then(h => h.remove()) }
  }, [drawer, view])

  // App aberto por dias em segundo plano: ao virar o dia, a data de presença (e o fim do
  // período do relatório) acompanham "hoje" — só se ainda estavam em "hoje" antes.
  const todayRef = useRef(toDateInputValue(new Date()))
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState !== 'visible') return
      const now = toDateInputValue(new Date())
      const prev = todayRef.current
      if (now === prev) return
      todayRef.current = now
      setAttendanceDate(d => (d === prev ? now : d))
      setReportDateTo(d => (d === prev ? now : d))
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  // ── Evaluate handlers ──────────────────────────────────────────────────────
  const selectStudent = (id: number) => { setSelected(id); setDrawer(false) }

  // ── Trocar de ficha deslizando (alunos do mesmo turma/grupo) ──────────────
  const mates = student ? students.filter(s => s.turma === student.turma && s.grupo === student.grupo).sort(byName) : []
  const mateIndex = student ? mates.findIndex(s => s.id === student.id) : -1
  const [swipeDir, setSwipeDir] = useState<'next' | 'prev' | null>(null)
  const touchStart = useRef<{ x: number; y: number } | null>(null)
  const goMate = (delta: 1 | -1) => {
    const target = mates[mateIndex + delta]
    if (!target) return
    setSwipeDir(delta === 1 ? 'next' : 'prev'); setSelected(target.id)
    document.querySelector('main')?.scrollTo({ top: 0 })
  }
  const onTouchStart = (e: React.TouchEvent) => {
    if ((e.target as HTMLElement).closest('textarea,input,select')) { touchStart.current = null; return }
    const p = e.touches[0]; touchStart.current = { x: p.clientX, y: p.clientY }
  }
  const onTouchEnd = (e: React.TouchEvent) => {
    const s0 = touchStart.current; touchStart.current = null
    if (!s0) return
    const p = e.changedTouches[0]; const dx = p.clientX - s0.x, dy = p.clientY - s0.y
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.6) goMate(dx < 0 ? 1 : -1)
  }

  // ── Notas calculadas (campos) ─────────────────────────────────────────────
  const patchScheme = (id: string, fn: (sc: GradeScheme) => GradeScheme) => setGradeSchemes(p => p.map(sc => (sc.id === id ? fn(sc) : sc)))
  const assignSkill = (schemeId: string, fieldId: string, skillId: string) => patchScheme(schemeId, sc => ({
    ...sc, fields: sc.fields.map(f => f.id === fieldId
      ? { ...f, skillIds: f.skillIds.includes(skillId) ? f.skillIds.filter(x => x !== skillId) : [...f.skillIds, skillId] }
      : { ...f, skillIds: f.skillIds.filter(x => x !== skillId) }),
  }))
  const redistribute = (id: string) => patchScheme(id, sc => {
    const parts = distribute(skills.map(s => s.id), sc.fields.length)
    return { ...sc, fields: sc.fields.map((f, i) => ({ ...f, skillIds: parts[i] })) }
  })

  const setRating = (skillId: string, value: number) => {
    if (selectedId === null) return
    setDrafts(prev => ({
      ...prev,
      [selectedId]: {
        ...draft,
        ratings: { ...draft.ratings, [skillId]: draft.ratings[skillId] === value ? 0 : value },
      },
    }))
  }

  const setComments = (comments: string) => {
    if (selectedId === null) return
    setDrafts(prev => ({ ...prev, [selectedId]: { ...draft, comments } }))
  }

  const handleSave = () => {
    if (!ratedCount || selectedId === null) return
    setEvals(prev => ({
      ...prev,
      [selectedId]: {
        ...draft,
        savedAt: new Date().toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
      },
    }))
  }

  const setAttendanceStatus = (status: boolean) => {
    if (selectedId === null || !attendanceDate) return
    setAttendance(current => {
      const studentRecords = { ...(current[selectedId] ?? {}) }
      if (studentRecords[attendanceDate] === status) {
        delete studentRecords[attendanceDate]
      } else {
        studentRecords[attendanceDate] = status
      }
      return { ...current, [selectedId]: studentRecords }
    })
  }

  const handleAddActivity = () => {
    if (!activityForm.name.trim()) return
    setActivities(current => [...current, {
      id: `activity_${Date.now()}`,
      name: activityForm.name.trim(),
      description: activityForm.description.trim(),
    }])
    setActivityForm({ name: '', description: '' })
    setAddingActivity(false)
  }

  const toggleActivityCompletion = (activityId: string, groupKey: string) => {
    setActivityCompletion(current => ({
      ...current,
      [activityId]: {
        ...(current[activityId] ?? {}),
        [groupKey]: !(current[activityId]?.[groupKey] ?? false),
      },
    }))
  }

  const deleteActivity = (activityId: string) => {
    setActivities(current => current.filter(activity => activity.id !== activityId))
    setActivityCompletion(current => {
      const next = { ...current }
      delete next[activityId]
      return next
    })
  }

  // ── Student CRUD ───────────────────────────────────────────────────────────
  const handleAddStudent = () => {
    if (!studentForm.name.trim()) return
    const id = Date.now()
    setStudents(p => [...p, {
      id, initials: makeInitials(studentForm.name),
      name:  studentForm.name.trim(),
      email: studentForm.email.trim(),
      turma: studentForm.turma.trim() || 'Sem Turma',
      grupo: studentForm.grupo.trim() || 'Sem Grupo',
    }])
    setStudentForm({ name: '', email: '', turma: '', grupo: '' })
    setAddingStudent(false)
  }

  const startEditStudent = (id: number) => {
    const s = students.find(s => s.id === id)
    if (!s) return
    setEditStudentId(id)
    setEditStudentForm({ name: s.name, email: s.email, turma: s.turma, grupo: s.grupo })
  }

  const saveEditStudent = () => {
    if (!editStudentForm.name.trim() || !editStudentId) return
    setStudents(p => p.map(s => s.id === editStudentId ? {
      ...s, initials: makeInitials(editStudentForm.name),
      name:  editStudentForm.name.trim(),
      email: editStudentForm.email.trim(),
      turma: editStudentForm.turma.trim() || 'Sem Turma',
      grupo: editStudentForm.grupo.trim() || 'Sem Grupo',
    } : s))
    setEditStudentId(null)
  }

  const deleteStudent = (id: number) => {
    setStudents(p => p.filter(s => s.id !== id))
    setEvals(p => { const n = { ...p }; delete n[id]; return n })
    setDrafts(p => { const n = { ...p }; delete n[id]; return n })
    setAttendance(p => { const n = { ...p }; delete n[id]; return n })
    if (selectedId === id) setSelected(null)
  }

  // ── Salvar / compartilhar arquivos ─────────────────────────────────────────
  const shareFile = async (filename: string, base64: string, title: string) => {
    const file = await Filesystem.writeFile({ path: filename, data: base64, directory: Directory.Cache })
    await Share.share({ title, dialogTitle: title, files: [file.uri] })
  }

  const saveWorkbook = async (wb: XLSX.WorkBook, filename: string) => {
    if (Capacitor.isNativePlatform()) {
      try {
        await shareFile(filename, XLSX.write(wb, { bookType: 'xlsx', type: 'base64' }), 'Exportar planilha')
      } catch (err) {
        if (!String(err).toLowerCase().includes('cancel')) notify('Não foi possível exportar a planilha.')
      }
    } else {
      XLSX.writeFile(wb, filename)
    }
  }

  // ── XLSX Import / Export ───────────────────────────────────────────────────
  const xlsxInputRef = useRef<HTMLInputElement>(null)
  const skillsXlsxInputRef = useRef<HTMLInputElement>(null)

  const appendSkillsSheet = (wb: XLSX.WorkBook) => {
    const rows = skills.map(skill => ({
      Critério: skill.label,
      Descrição: skill.description,
    }))
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Critérios')
  }

  const handleExport = () => {
    const rows = students.map(s => {
      const ev  = evals[s.id]
      const row: Record<string, string | number> = {
        Nome:  s.name,
        Email: s.email,
        Turma: s.turma,
        Grupo: s.grupo,
      }
      skills.forEach(sk => {
        row[sk.label] = ev?.ratings[sk.id] ?? ''
      })
      const avg = ev ? getAverage(ev.ratings) : null
      row['Média'] = avg != null ? parseFloat(avg.toFixed(2)) : ''
      row['Observações'] = ev?.comments ?? ''
      const fq = getAttendanceSummary(s.id)
      row['Frequência (%)'] = fq.percentage != null ? Math.round(fq.percentage) : ''
      gradeSchemes.forEach(sc => { const r = ev ? computeScheme(sc, ev.ratings) : null; row[`Nota: ${sc.name}`] = r && r.final !== null ? parseFloat(r.final.toFixed(2)) : '' })
      return row
    })

    const ws = XLSX.utils.json_to_sheet(rows)
    const wb = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(wb, ws, 'Avaliações')
    appendSkillsSheet(wb)
    void saveWorkbook(wb, `MedEval_${new Date().toISOString().slice(0, 10)}.xlsx`)
  }

  // normaliza textos para comparar nomes/cabeçalhos (sem acento, caixa ou espaços extras)
  const norm = (v: unknown) =>
    String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

  // aceita 4, "4", "4,0", "4/5"; vazio/0/fora de 1–5 = sem nota
  const parseRating = (v: unknown): number | null => {
    if (v === '' || v === null || v === undefined) return null
    const n = typeof v === 'number' ? v : parseFloat(String(v).replace(',', '.').trim())
    if (!Number.isFinite(n) || n < 1 || n > 5) return null
    return Math.round(n)
  }

  const readSkillsRows = (ws?: XLSX.WorkSheet): Skill[] => {
    if (!ws) return []
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: '' })
    return rows
      .map((row, index) => ({
        id: `skill_${Date.now()}_${index}`,
        label: String(row['Critério'] ?? row['Criterio'] ?? row['Nome'] ?? '').trim(),
        description: String(row['Descrição'] ?? row['Descricao'] ?? '').trim(),
      }))
      .filter(skill => skill.label)
  }

  const importSkillsFromSheet = (ws?: XLSX.WorkSheet) => {
    const imported = readSkillsRows(ws)
    if (!imported.length) return
    setSkills(current => {
      const labels = new Set(current.map(skill => norm(skill.label)))
      return [...current, ...imported.filter(skill => !labels.has(norm(skill.label)))]
    })
  }

  const handleImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target
    const file = input.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = ev => {
      try {
        const wb = XLSX.read(new Uint8Array(ev.target!.result as ArrayBuffer), { type: 'array', codepage: 65001 })

        // aba dos alunos: a primeira que tiver uma coluna de nome ("Avaliações" tem prioridade)
        const NAME_KEYS = ['nome', 'aluno', 'nome do aluno', 'name']
        const sheetOrder = [...wb.SheetNames].sort((x, y) => Number(norm(y) === 'avaliacoes') - Number(norm(x) === 'avaliacoes'))
        let rows: Record<string, unknown>[] = []
        let nameKey = ''
        for (const sheetName of sheetOrder) {
          const r = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sheetName], { defval: '' })
          const k = r.length ? Object.keys(r[0]).find(h => NAME_KEYS.includes(norm(h))) : undefined
          if (k) { rows = r; nameKey = k; break }
        }
        if (!nameKey) { notify('Planilha sem coluna "Nome". Use as colunas Nome, Email, Turma, Grupo e uma por critério.'); return }

        const headers = Object.keys(rows[0]).filter(h => h.trim() && !h.startsWith('__EMPTY'))
        const find = (...names: string[]) => headers.find(h => names.includes(norm(h)))
        const emailKey = find('email', 'e-mail')
        const turmaKey = find('turma')
        const grupoKey = find('grupo')
        const commentKey = find('observacoes', 'observacao', 'comentarios', 'comentario', 'feedback')
        const reserved = new Set([nameKey, emailKey, turmaKey, grupoKey, commentKey,
          ...headers.filter(h => norm(h).startsWith('nota:') || ['media', 'frequencia', 'frequencia (%)', 'nota final', 'matricula', 'id', '#', 'n'].includes(norm(h)))])

        // critérios: os já cadastrados + os da aba "Critérios" (se houver)
        const skillsNext: Skill[] = [...skills]
        const bySkill = new Map<string, Skill>(skillsNext.map(s => [norm(s.label), s] as [string, Skill]))
        const sheetSkills = wb.SheetNames.includes('Critérios') ? readSkillsRows(wb.Sheets['Critérios']) : []
        let createdSkills = 0
        const addSkill = (label: string, description = '') => {
          const sk: Skill = { id: `skill_${Date.now()}_${createdSkills}`, label, description }
          skillsNext.push(sk); bySkill.set(norm(label), sk); createdSkills++
          return sk
        }
        sheetSkills.forEach(sk => { if (!bySkill.has(norm(sk.label))) addSkill(sk.label, sk.description) })

        // colunas de nota: cabeçalho igual a um critério OU coluna desconhecida só com valores de 1 a 5
        const ratingCols: { key: string; skillId: string }[] = []
        headers.filter(h => !reserved.has(h)).forEach(h => {
          const known = bySkill.get(norm(h))
          if (known) { ratingCols.push({ key: h, skillId: known.id }); return }
          const filled = rows.map(r => r[h]).filter(v => String(v ?? '').trim() !== '')
          if (filled.length && filled.every(v => parseRating(v) !== null)) {
            ratingCols.push({ key: h, skillId: addSkill(h.trim()).id })
          }
        })

        // alunos + notas
        const studentsNext: Student[] = students.map(s => ({ ...s }))
        const byName = new Map<string, Student>(studentsNext.map(s => [norm(s.name), s] as [string, Student]))
        const evalsNext: Record<number, Eval> = { ...evals }
        const draftsNext: Record<number, Eval> = { ...drafts }
        const now = new Date().toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
        let nextId = Math.max(0, ...students.map(s => s.id)) + 1
        let added = 0
        let graded = 0

        rows.forEach(row => {
          const name = String(row[nameKey] ?? '').trim()
          if (!name) return
          const email = emailKey ? String(row[emailKey] ?? '').trim() : ''
          let st: Student | undefined = byName.get(norm(name))
          if (!st) {
            st = {
              id: nextId++, name, email, initials: makeInitials(name),
              turma: (turmaKey && String(row[turmaKey] ?? '').trim()) || 'Sem Turma',
              grupo: (grupoKey && String(row[grupoKey] ?? '').trim()) || 'Sem Grupo',
            }
            studentsNext.push(st); byName.set(norm(name), st); added++
          } else if (!st.email && email) {
            st.email = email
          }

          const imported: Record<string, number> = {}
          ratingCols.forEach(({ key, skillId }) => {
            const r = parseRating(row[key])
            if (r !== null) imported[skillId] = r
          })
          if (!Object.keys(imported).length) return

          const comment = commentKey ? String(row[commentKey] ?? '').trim() : ''
          const base = draftsNext[st.id] ?? evalsNext[st.id] ?? { ratings: {}, comments: '' }
          const merged: Eval = { ratings: { ...base.ratings, ...imported }, comments: comment || base.comments }
          evalsNext[st.id] = { ...merged, savedAt: now }
          draftsNext[st.id] = merged
          graded++
        })

        setStudents(studentsNext)
        if (createdSkills) setSkills(skillsNext)
        setEvals(evalsNext)
        setDrafts(draftsNext)

        const parts = [`${added} aluno(s) novo(s)`, `${graded} avaliação(ões) com notas importada(s)`]
        if (createdSkills) parts.push(`${createdSkills} critério(s) criado(s)`)
        notify(parts.join(' · '))
      } catch {
        notify('Não foi possível ler a planilha.')
      } finally {
        input.value = ''
      }
    }
    reader.readAsArrayBuffer(file)
  }

  const handleExportSkills = () => {
    const wb = XLSX.utils.book_new()
    appendSkillsSheet(wb)
    void saveWorkbook(wb, `MedEval_criterios_${new Date().toISOString().slice(0, 10)}.xlsx`)
  }

  const handleImportSkills = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = event => {
      try {
        const wb = XLSX.read(new Uint8Array(event.target!.result as ArrayBuffer), { type: 'array', codepage: 65001 })
        importSkillsFromSheet(wb.Sheets['Critérios'] ?? wb.Sheets[wb.SheetNames[0]])
      } catch {
        // Ignore malformed spreadsheets and preserve the current criteria.
      }
      e.target.value = ''
    }
    reader.readAsArrayBuffer(file)
  }

  const buildReportPdf = async (reportStudent: Student) => {
    const evaluation = evals[reportStudent.id]
    if (!evaluation) return null

    const { jsPDF } = await import('jspdf')
    const doc = new jsPDF({ unit: 'mm', format: 'a4' })
    const pageW = doc.internal.pageSize.getWidth()
    const pageH = doc.internal.pageSize.getHeight()
    const M = 20
    const average = getAverage(evaluation.ratings)
    const frequency = getAttendanceSummary(reportStudent.id)
    let y = 0

    const ensure = (h: number) => { if (y + h > pageH - M) { doc.addPage(); y = M + 4 } }

    doc.setTextColor(89, 90, 148)
    doc.setFont('helvetica', 'bold')
    doc.setFontSize(22)
    doc.text('MedEval', M, 22)
    doc.setFontSize(14)
    doc.text('Relatório individual de avaliação', M, 32)
    doc.setDrawColor(220, 227, 244)
    doc.line(M, 38, pageW - M, 38)

    doc.setTextColor(37, 38, 74)
    doc.setFontSize(13)
    doc.text(doc.splitTextToSize(reportStudent.name, pageW - 2 * M - 40)[0] as string, M, 49)
    doc.setFont('helvetica', 'normal')
    doc.setFontSize(10)
    doc.setTextColor(98, 100, 154)
    doc.text(`${reportStudent.turma}  |  ${reportStudent.grupo}`, M, 56)
    if (evaluation.savedAt) doc.text(`Avaliação salva em ${evaluation.savedAt}`, M, 62)
    doc.text(
      `Frequência de ${fmtDate(reportDateFrom)} a ${fmtDate(reportDateTo)}: ${frequency.percentage === null ? 'sem registros' : `${frequency.percentage.toFixed(0)}% (${frequency.present}/${frequency.total})`}`,
      M, 68,
    )

    if (average !== null) {
      const meta = getRatingMeta(average)
      doc.setTextColor(205, 94, 42)
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(20)
      doc.text(average.toFixed(1), pageW - M, 50, { align: 'right' })
      doc.setFontSize(9)
      doc.text(meta.label, pageW - M, 56, { align: 'right' })
    }

    doc.text(`Professor responsável: ${user.name}`, M, 74)
    y = 88
    doc.setFontSize(10)
    skills.forEach(skill => {
      const rating = evaluation.ratings[skill.id]
      if (!rating) return
      ensure(16)
      doc.setFillColor(238, 241, 251)
      doc.roundedRect(M, y - 6, pageW - 2 * M, 12, 2, 2, 'F')
      doc.setTextColor(68, 69, 111)
      doc.setFont('helvetica', 'normal')
      doc.text(skill.label, M + 4, y + 1.5)
      doc.setTextColor(89, 90, 148)
      doc.setFont('helvetica', 'bold')
      doc.text(`${rating} / 5  -  ${getRatingMeta(rating).label}`, pageW - M - 4, y + 1.5, { align: 'right' })
      y += 15
    })

    gradeSchemes.forEach(sc => {
      const r = computeScheme(sc, evaluation.ratings)
      if (r.final === null) return
      ensure(18 + r.fields.length * 5)
      y += 2
      doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(89, 90, 148)
      doc.text(`${sc.name}: ${fmtGrade(r.final)} / ${sc.max}${r.complete ? '' : ' (parcial)'}`, M, y)
      y += 6
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(68, 69, 111)
      r.fields.forEach(f => { ensure(6); doc.text(`${f.field.name}: ${fmtGrade(f.value)}`, M + 4, y); y += 5 })
      y += 3; doc.setFontSize(10)
    })

    if (evaluation.comments.trim()) {
      ensure(20)
      y += 4
      doc.setTextColor(89, 90, 148)
      doc.setFont('helvetica', 'bold')
      doc.setFontSize(11)
      doc.text('Observações e feedback', M, y)
      y += 7
      doc.setTextColor(68, 69, 111)
      doc.setFont('helvetica', 'normal')
      doc.setFontSize(10)
      const lines = doc.splitTextToSize(evaluation.comments, pageW - 2 * M) as string[]
      lines.forEach(line => { ensure(6); doc.text(line, M, y); y += 5.5 })
    }

    const safeName = reportStudent.name.replace(/[^\p{L}\p{N}]+/gu, '_')
    return { doc, filename: `MedEval_${safeName}.pdf` }
  }

  const handleSharePdf = async (reportStudent: Student) => {
    try {
      const built = await buildReportPdf(reportStudent)
      if (!built) return
      const { doc, filename } = built
      if (Capacitor.isNativePlatform()) {
        const base64 = doc.output('datauristring').split(',')[1]
        await shareFile(filename, base64, `Relatório de ${reportStudent.name}`)
      } else {
        // Navegador do celular: abre o menu de compartilhar (Gmail, WhatsApp...) quando disponível
        const file = new File([doc.output('blob')], filename, { type: 'application/pdf' })
        const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean }
        if (nav.canShare?.({ files: [file] })) {
          try { await nav.share({ title: `Relatório de ${reportStudent.name}`, files: [file] }); return }
          catch (e) { if (String(e).includes('Abort')) return }
        }
        doc.save(filename)
      }
    } catch (err) {
      if (!String(err).toLowerCase().includes('cancel')) notify('Não foi possível gerar o PDF.')
    }
  }

  const buildEmail = (reportStudent: Student) => {
    const evaluation = evals[reportStudent.id]
    const average = getAverage(evaluation.ratings)
    const criteria = skills
      .filter(skill => evaluation.ratings[skill.id])
      .map(skill => `• ${skill.label}: ${evaluation.ratings[skill.id]}/5 (${getRatingMeta(evaluation.ratings[skill.id]).label})`)
      .join('\n')
    const fields: Record<string, string> = {
      nome: reportStudent.name,
      primeiro_nome: reportStudent.name.split(' ')[0],
      turma: reportStudent.turma,
      grupo: reportStudent.grupo,
      professor: user.name,
      notas_calculadas: gradeSchemes
        .map(sc => { const r = computeScheme(sc, evaluation.ratings); return r.final === null ? null : `• ${sc.name}: ${fmtGrade(r.final)} / ${sc.max}${r.complete ? '' : ' (parcial)'}` })
        .filter(Boolean).join('\n') || 'Nenhuma nota calculada.',
      notas: criteria || 'Nenhuma nota registrada.',
      media: average !== null ? `${average.toFixed(1)} (${getRatingMeta(average).label})` : 'Não calculada',
      observacoes: evaluation.comments.trim() || 'Sem observações adicionais.',
      frequencia: (() => {
        const sm = getAttendanceSummary(reportStudent.id)
        return sm.percentage === null ? 'Sem registros no período' : `${sm.percentage.toFixed(0)}% (${sm.present}/${sm.total})`
      })(),
    }
    const fill = (template: string) =>
      Object.entries(fields).reduce((msg, [k, v]) => msg.split(`{${k}}`).join(v), template)
    return {
      subject: fill(emailTemplate.subject),
      body: fill(emailTemplate.body).replace(/\r?\n/g, '\r\n'),
    }
  }

  const handleEmailReport = (reportStudent: Student) => {
    if (!evals[reportStudent.id]) return
    if (!isEmail(reportStudent.email)) { notify('Cadastre um e-mail válido para este aluno em Configurações.'); return }
    const { subject, body } = buildEmail(reportStudent)
    window.location.href = `mailto:${reportStudent.email.trim()}`
      + `?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
  }

  // ── Skill CRUD ─────────────────────────────────────────────────────────────
  const handleAddSkill = () => {
    if (!skillForm.label.trim()) return
    const id = `skill_${Date.now()}`
    setSkills(p => [...p, { id, label: skillForm.label.trim(), description: skillForm.description.trim() }])
    setSkillForm({ label: '', description: '' })
    setAddingSkill(false)
  }

  const startEditSkill = (id: string) => {
    const sk = skills.find(s => s.id === id)
    if (!sk) return
    setEditSkillId(id)
    setEditSkillForm({ label: sk.label, description: sk.description })
  }

  const saveEditSkill = () => {
    if (!editSkillForm.label.trim() || !editSkillId) return
    setSkills(p => p.map(sk => sk.id === editSkillId
      ? { ...sk, label: editSkillForm.label.trim(), description: editSkillForm.description.trim() }
      : sk))
    setEditSkillId(null)
  }

  const deleteSkill = (id: string) => {
    if (skills.length <= 1) return
    setSkills(p => p.filter(s => s.id !== id))
    setGradeSchemes(p => p.map(sc => ({ ...sc, fields: sc.fields.map(f => ({ ...f, skillIds: f.skillIds.filter(x => x !== id) })) })))
    const clean = (r: Record<string, number>) => { const n = { ...r }; delete n[id]; return n }
    setDrafts(p => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, { ...v, ratings: clean(v.ratings) }])))
    setEvals(p => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, { ...v, ratings: clean(v.ratings) }])))
  }

  // ── Sidebar list grouped by turma → grupo ─────────────────────────────────
  const StudentList = () => {
    // Build turma → grupo → students tree
    const tree: Record<string, Record<string, Student[]>> = {}
    for (const s of students) {
      if (!tree[s.turma]) tree[s.turma] = {}
      if (!tree[s.turma][s.grupo]) tree[s.turma][s.grupo] = []
      tree[s.turma][s.grupo].push(s)
    }
    Object.values(tree).forEach(g => Object.values(g).forEach(list => list.sort(byName)))
    const turmaKeys = Object.keys(tree).sort(cmpKey)

    return (
      <>
        <div style={{ flex: 1, overflowY: 'auto', padding: '6px 0' }}>
          {turmaKeys.map(turma => {
            const turmaOpen = !!expandedTurmas[turma]
            const turmaTotal = Object.values(tree[turma]).reduce((total, list) => total + list.length, 0)
            return (
              <div key={turma}>
                <button
                  onClick={() => setExpandedTurmas(current => ({ ...current, [turma]: !turmaOpen }))}
                  aria-expanded={turmaOpen}
                  style={{ width: '100%', padding: '10px 14px', display: 'flex', alignItems: 'center', gap: 8, border: 'none', borderBottom: `1px solid ${BORDER}`, backgroundColor: turmaOpen ? '#F6F7FC' : WHITE, cursor: 'pointer', textAlign: 'left' }}
                >
                  <span style={{ color: MUTED, fontSize: 14, transform: turmaOpen ? 'rotate(90deg)' : 'rotate(0)', transition: 'transform 0.15s' }}>›</span>
                  <span style={{ flex: 1, fontSize: 11, fontWeight: 800, letterSpacing: '0.08em', color: NAVY, textTransform: 'uppercase' }}>{turma}</span>
                  <span style={{ fontSize: 10, color: MUTED }}>{turmaTotal}</span>
                </button>
                {turmaOpen && Object.keys(tree[turma]).sort(cmpKey).map(grupo => {
                  const groupKey = `${turma}::${grupo}`
                  const grupoOpen = !!expandedGrupos[groupKey]
                  return (
                    <div key={grupo}>
                      <button
                        onClick={() => setExpandedGrupos(current => ({ ...current, [groupKey]: !grupoOpen }))}
                        aria-expanded={grupoOpen}
                        style={{ width: '100%', padding: '8px 16px 8px 28px', display: 'flex', alignItems: 'center', gap: 7, border: 'none', borderBottom: grupoOpen ? `1px solid ${BORDER}` : 'none', backgroundColor: '#F6F7FC', cursor: 'pointer', textAlign: 'left' }}
                      >
                        <span style={{ color: MUTED, fontSize: 13, transform: grupoOpen ? 'rotate(90deg)' : 'rotate(0)', transition: 'transform 0.15s' }}>›</span>
                        <span style={{ flex: 1, fontSize: 11, fontWeight: 600, color: '#62649A' }}>{grupo}</span>
                        <span style={{ fontSize: 10, color: MUTED }}>{tree[turma][grupo].length}</span>
                      </button>
                      {grupoOpen && tree[turma][grupo].map(s => {
                    const avg    = evals[s.id] ? getAverage(evals[s.id].ratings) : null
                    const active = s.id === selectedId
                    return (
                      <button key={s.id} onClick={() => selectStudent(s.id)} style={{
                        width: '100%', textAlign: 'left', display: 'flex', alignItems: 'center', gap: 10,
                        padding: '7px 14px 7px 38px', border: 'none', cursor: 'pointer',
                        borderLeft: `3px solid ${active ? TEAL : 'transparent'}`,
                        backgroundColor: active ? '#EEF1FB' : 'transparent',
                        transition: 'background 0.12s',
                      }}>
                        <Initials text={s.initials} active={active} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 500, color: TEXT, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{s.name}</div>
                        </div>
                        {avg !== null
                          ? <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 6px', borderRadius: 6, color: getRatingMeta(avg).color, backgroundColor: getRatingMeta(avg).bg, fontFamily: 'JetBrains Mono, monospace', flexShrink: 0 }}>{avg.toFixed(1)}</span>
                          : <div style={{ width: 7, height: 7, borderRadius: 9999, backgroundColor: BORDER, flexShrink: 0 }} />
                        }
                      </button>
                    )
                      })}
                    </div>
                  )
                })}
              </div>
            )
          })}
        </div>
        {/* rodapé fixo: Configurações */}
        <div style={{ flexShrink: 0, borderTop: `1px solid ${BORDER}`, padding: '10px 12px', paddingBottom: 'calc(10px + env(safe-area-inset-bottom, 0px))', backgroundColor: WHITE }}>
          <div style={{ fontSize: 11, color: MUTED, marginBottom: 8, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user.name}</div>
          <button onClick={() => { setView('manage'); setDrawer(false) }} aria-label="Configurações" style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', borderRadius: 10, border: `1.5px solid ${view === 'manage' ? NAVY : BORDER}`, backgroundColor: view === 'manage' ? '#EEF1FB' : WHITE, color: NAVY, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
            <GearIcon /> Configurações
          </button>
        </div>
      </>
    )
  }

  // ── Shared input helpers ───────────────────────────────────────────────────
  const focusBorder = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => (e.target.style.borderColor = TEAL)
  const blurBorder  = (e: React.FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => (e.target.style.borderColor = BORDER)

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', fontFamily: 'Inter, system-ui, sans-serif', backgroundColor: BG, color: TEXT }}>

      {/* ── Header ── */}
      <header style={{
        backgroundColor: NAVY, color: WHITE, display: 'flex', alignItems: 'flex-end',
        padding: isMobile ? '0 10px' : '0 16px', gap: isMobile ? 6 : 10, flexShrink: 0, position: 'sticky', top: 0, zIndex: 50,
        paddingTop: 'env(safe-area-inset-top, 0px)',
        minHeight: 'calc(56px + env(safe-area-inset-top, 0px))',
        height: 'auto',
      }}>
        {/* inner row — sits below the safe-area notch */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', height: 56 }}>

          {/* Hamburger — mobile only, evaluate view */}
          {isMobile && view === 'evaluate' && (
            <button onClick={() => setDrawer(true)} aria-label="Abrir lista de alunos" style={{ background: 'none', border: 'none', cursor: 'pointer', color: WHITE, padding: '6px 4px', display: 'flex', flexDirection: 'column', gap: 5, flexShrink: 0 }}>
              {[0, 1, 2].map(i => <div key={i} style={{ width: 20, height: 2, backgroundColor: WHITE, borderRadius: 2 }} />)}
            </button>
          )}

          <div style={{ fontFamily: 'DM Serif Display, Georgia, serif', fontSize: isMobile ? 16 : 21, letterSpacing: '-0.02em', flexShrink: 0 }}>
            MedEval
          </div>

          {!isMobile && (
            <>
              <div style={{ width: 1, height: 16, backgroundColor: 'rgba(255,255,255,0.2)', flexShrink: 0 }} />
              <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.45)', flexShrink: 0 }}>Habilidades Práticas</div>
            </>
          )}

          <div style={{ flex: 1 }} />

          {/* Nav tabs */}
          <div style={{ display: 'flex', gap: 2, backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 8, padding: 3, minWidth: 0, overflowX: 'auto', flexShrink: 1 }}>
            {([
              { value: 'evaluate', label: 'Avaliar', ariaLabel: 'Avaliar' },
              { value: 'report', label: 'Relatório', ariaLabel: 'Relatório' },
              { value: 'activities', label: 'Atividades', ariaLabel: 'Atividades' },
            ] as { value: View; label: React.ReactNode; ariaLabel: string }[]).map(item => (
              <button key={item.value} onClick={() => setView(item.value)} aria-label={item.ariaLabel} title={item.ariaLabel} style={{
                padding: isMobile ? '5px 7px' : '5px 13px', flexShrink: 0, borderRadius: 6, border: 'none', cursor: 'pointer',
                fontSize: isMobile ? 11 : 13, fontWeight: 500, display: 'flex', alignItems: 'center', justifyContent: 'center',
                backgroundColor: view === item.value ? WHITE : 'transparent',
                color: view === item.value ? NAVY : 'rgba(255,255,255,0.65)',
                transition: 'all 0.15s',
              }}>
                {item.label}
              </button>
            ))}
          </div>

          {!isMobile && <div style={{ flex: 1 }} />}
        </div>
      </header>

      {/* ── Mobile Drawer ── */}
      <>
        <div onClick={() => setDrawer(false)} style={{
          position: 'fixed', inset: 0, zIndex: 60,
          backgroundColor: 'rgba(0,0,0,0.45)',
          opacity: drawer ? 1 : 0,
          pointerEvents: drawer ? 'auto' : 'none',
          transition: 'opacity 0.25s',
        }} />
        <div style={{
          position: 'fixed', top: 0, left: 0, bottom: 0, zIndex: 70,
          width: 280, backgroundColor: WHITE, display: 'flex', flexDirection: 'column',
          boxShadow: '4px 0 24px rgba(0,0,0,0.15)',
          transform: drawer ? 'translateX(0)' : 'translateX(-100%)',
          transition: 'transform 0.28s cubic-bezier(0.4,0,0.2,1)',
        }}>
          <div style={{ backgroundColor: NAVY, color: WHITE, display: 'flex', alignItems: 'flex-end', padding: '0 16px', gap: 10, flexShrink: 0, paddingTop: 'env(safe-area-inset-top, 0px)', minHeight: 'calc(56px + env(safe-area-inset-top, 0px))' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, width: '100%', height: 56 }}>
              <div style={{ fontFamily: 'DM Serif Display, Georgia, serif', fontSize: 18 }}>MedEval</div>
              <div style={{ flex: 1 }} />
              <button onClick={() => setDrawer(false)} aria-label="Fechar" style={{ background: 'none', border: 'none', color: WHITE, cursor: 'pointer', fontSize: 22, lineHeight: 1, padding: 4, opacity: 0.7 }}>×</button>
            </div>
          </div>
          <StudentList />
        </div>
      </>

      {/* ── Main layout ── */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden', height: 'calc(100vh - 56px - env(safe-area-inset-top, 0px))' }}>

        {/* Desktop sidebar */}
        {!isMobile && view === 'evaluate' && (
          <aside style={{ width: 264, flexShrink: 0, backgroundColor: WHITE, borderRight: `1px solid ${BORDER}`, display: 'flex', flexDirection: 'column' }}>
            <StudentList />
          </aside>
        )}

        {/* Content area */}
        <main style={{ flex: 1, overflowY: 'auto' }}>

          {/* ════ EVALUATE ════ */}
          {view === 'evaluate' && student && (
            <div key={student.id} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}
              style={{ maxWidth: 680, margin: '0 auto', padding: isMobile ? '20px 16px 80px' : '40px 40px 80px', touchAction: 'pan-y', animation: swipeDir === 'next' ? 'slideFromRight .22s ease-out' : swipeDir === 'prev' ? 'slideFromLeft .22s ease-out' : undefined }}>

              {mates.length > 1 && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16 }}>
                  <button onClick={() => goMate(-1)} disabled={mateIndex <= 0} aria-label="Aluno anterior" style={{ width: 36, height: 36, borderRadius: 10, border: `1.5px solid ${BORDER}`, backgroundColor: WHITE, color: NAVY, fontSize: 18, cursor: mateIndex <= 0 ? 'not-allowed' : 'pointer', opacity: mateIndex <= 0 ? 0.35 : 1 }}>‹</button>
                  <div style={{ flex: 1, textAlign: 'center', fontSize: 12, color: MUTED }}>
                    <b style={{ color: NAVY }}>Aluno {mateIndex + 1} de {mates.length}</b> · {student.grupo}
                    {isMobile && <div style={{ fontSize: 10, marginTop: 2 }}>Deslize para o lado para trocar de ficha</div>}
                  </div>
                  <button onClick={() => goMate(1)} disabled={mateIndex >= mates.length - 1} aria-label="Próximo aluno" style={{ width: 36, height: 36, borderRadius: 10, border: `1.5px solid ${BORDER}`, backgroundColor: WHITE, color: NAVY, fontSize: 18, cursor: mateIndex >= mates.length - 1 ? 'not-allowed' : 'pointer', opacity: mateIndex >= mates.length - 1 ? 0.35 : 1 }}>›</button>
                </div>
              )}

              {/* Student header */}
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 28 }}>
                <div>
                  <h1 style={{ fontFamily: 'DM Serif Display, Georgia, serif', fontSize: isMobile ? 24 : 30, color: NAVY, fontWeight: 400, lineHeight: 1.15, marginBottom: 6 }}>
                    {student.name}
                  </h1>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, fontSize: 12, color: MUTED, alignItems: 'center' }}>
                    <span>{student.turma}</span>
                    <span>·</span>
                    <span>{student.grupo}</span>
                    {savedEval && (
                      <>
                        <span>·</span>
                        <span style={{ color: OK }}>Salvo {savedEval.savedAt}</span>
                      </>
                    )}
                  </div>
                </div>
                {draftAvg != null && (
                  <div style={{ textAlign: 'right', flexShrink: 0, marginLeft: 16 }}>
                    <div style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: 28, fontWeight: 700, color: getRatingMeta(draftAvg).color, lineHeight: 1 }}>
                      {draftAvg.toFixed(1)}
                    </div>
                    <div style={{ fontSize: 11, color: getRatingMeta(draftAvg).color, marginTop: 3, fontWeight: 500 }}>
                      {getRatingMeta(draftAvg).label}
                    </div>
                  </div>
                )}
              </div>

              {/* Attendance */}
              <div style={{ backgroundColor: WHITE, border: `1.5px solid ${BORDER}`, borderRadius: 14, padding: '14px 17px', marginBottom: 14, display: 'flex', alignItems: isMobile ? 'stretch' : 'center', flexDirection: isMobile ? 'column' : 'row', gap: 12 }}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: TEXT }}>Presença</div>
                  <div style={{ fontSize: 12, color: MUTED, marginTop: 2 }}>Registre a frequência do aluno na data selecionada.</div>
                </div>
                <input
                  type="date"
                  value={attendanceDate}
                  onChange={e => setAttendanceDate(e.target.value)}
                  style={{ ...inputStyle(), width: isMobile ? '100%' : 145 }}
                />
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7 }}>
                  <button
                    onClick={() => setAttendanceStatus(true)}
                    style={{ padding: '9px 13px', borderRadius: 8, border: `1.5px solid ${selectedAttendance === true ? OK : BORDER}`, backgroundColor: selectedAttendance === true ? OK_BG : WHITE, color: selectedAttendance === true ? OK : MUTED, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                  >
                    Presente
                  </button>
                  <button
                    onClick={() => setAttendanceStatus(false)}
                    style={{ padding: '9px 13px', borderRadius: 8, border: `1.5px solid ${selectedAttendance === false ? WARN : BORDER}`, backgroundColor: selectedAttendance === false ? WARN_BG : WHITE, color: selectedAttendance === false ? WARN : MUTED, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                  >
                    Ausente
                  </button>
                </div>
              </div>

              {/* Skill cards */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {skills.map(skill => {
                  const rating = draft.ratings[skill.id] || 0
                  const meta   = rating > 0 ? getRatingMeta(rating) : null
                  return (
                    <div key={skill.id} style={{
                      backgroundColor: WHITE,
                      border: `1.5px solid ${meta ? meta.border : BORDER}`,
                      borderRadius: 14, padding: '15px 17px',
                      transition: 'border-color 0.2s',
                    }}>
                      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 11 }}>
                        <div>
                          <div style={{ fontSize: 14, fontWeight: 600, color: TEXT }}>{skill.label}</div>
                          {skill.description && <div style={{ fontSize: 12, color: MUTED, marginTop: 2 }}>{skill.description}</div>}
                        </div>
                        {meta && (
                          <span style={{ fontSize: 11, fontWeight: 500, padding: '3px 9px', borderRadius: 9999, color: meta.color, backgroundColor: meta.bg, flexShrink: 0, marginLeft: 12 }}>
                            {meta.label}
                          </span>
                        )}
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        {RATING_META.map(r => (
                          <button key={r.value} onClick={() => setRating(skill.id, r.value)} title={r.label} style={{
                            flex: 1, height: 44, borderRadius: 10, cursor: 'pointer',
                            border: `1.5px solid ${rating === r.value ? r.color : r.border}`,
                            backgroundColor: rating === r.value ? r.color : r.bg,
                            color: rating === r.value ? WHITE : r.color,
                            fontFamily: 'JetBrains Mono, monospace', fontSize: 16, fontWeight: 700,
                            transition: 'all 0.15s',
                          }}>
                            {r.value}
                          </button>
                        ))}
                      </div>
                    </div>
                  )
                })}
              </div>

              {gradeSchemes.length > 0 && ratedCount > 0 && (
                <div style={{ marginTop: 20, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {gradeSchemes.map(sc => {
                    const r = computeScheme(sc, draft.ratings)
                    return (
                      <div key={sc.id} style={{ backgroundColor: WHITE, border: `1.5px solid ${BORDER}`, borderRadius: 14, padding: '12px 14px' }}>
                        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 }}>
                          <div style={{ fontSize: 13, fontWeight: 600, color: TEXT, minWidth: 0 }}>{sc.name}{!r.complete && <span style={{ fontSize: 10, color: WARN, marginLeft: 6 }}>parcial</span>}</div>
                          <div style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: 22, fontWeight: 700, color: NAVY }}>{fmtGrade(r.final)}<span style={{ fontSize: 11, color: MUTED }}> /{sc.max}</span></div>
                        </div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
                          {r.fields.map(f => (
                            <span key={f.field.id} style={{ fontSize: 11, padding: '3px 8px', borderRadius: 9999, backgroundColor: '#EEF0F9', color: '#44456F' }}>{f.field.name}: <b>{fmtGrade(f.value)}</b></span>
                          ))}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              {/* Comments */}
              <div style={{ marginTop: 20 }}>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#44456F', marginBottom: 7 }}>
                  Observações e Feedback
                </label>
                <textarea
                  value={draft.comments}
                  onChange={e => setComments(e.target.value)}
                  placeholder="Registre pontos de destaque, dificuldades observadas e orientações para o aluno..."
                  rows={4}
                  onFocus={focusBorder}
                  onBlur={blurBorder}
                  style={{ width: '100%', borderRadius: 12, border: `1.5px solid ${BORDER}`, padding: '11px 14px', fontSize: 14, color: '#32335A', resize: 'none', fontFamily: 'Inter, system-ui, sans-serif', outline: 'none', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 14 }}>
                <div style={{ fontSize: 12, color: MUTED }}>{ratedCount} de {skills.length} critérios avaliados</div>
                <button onClick={handleSave} disabled={!ratedCount} style={{
                  padding: '10px 22px', borderRadius: 10, fontSize: 14, fontWeight: 600, border: 'none',
                  cursor: ratedCount ? 'pointer' : 'not-allowed',
                  backgroundColor: isSaved ? OK : NAVY,
                  color: WHITE, opacity: ratedCount ? 1 : 0.4, transition: 'all 0.2s',
                }}>
                  {isSaved ? '✓ Avaliação Salva' : 'Salvar Avaliação'}
                </button>
              </div>
            </div>
          )}

          {view === 'evaluate' && !student && (
            <div style={{ minHeight: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: isMobile ? '32px 20px 96px' : '40px' }}>
              <div style={{ maxWidth: 380, textAlign: 'center' }}>
                <div style={{ width: 48, height: 48, borderRadius: 14, backgroundColor: '#E3E8F8', color: TEAL, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px', fontFamily: 'DM Serif Display, Georgia, serif', fontSize: 22 }}>
                  M
                </div>
                <div style={{ fontFamily: 'DM Serif Display, Georgia, serif', fontSize: isMobile ? 22 : 26, color: NAVY, marginBottom: 7 }}>
                  Selecione um aluno
                </div>
                <div style={{ color: MUTED, fontSize: 14, lineHeight: 1.6 }}>
                  Selecione o aluno na aba ao lado para visualizar ou iniciar uma avaliação.
                </div>
                {isMobile && (
                  <button onClick={() => setDrawer(true)} style={{ marginTop: 20, padding: '10px 18px', borderRadius: 10, border: 'none', backgroundColor: NAVY, color: WHITE, fontSize: 14, fontWeight: 600, cursor: 'pointer' }}>
                    Selecionar aluno
                  </button>
                )}
              </div>
            </div>
          )}

          {/* ════ REPORT ════ */}
          {view === 'report' && (
            <div style={{ padding: isMobile ? '18px 10px 80px' : '40px 40px 80px', minWidth: 0 }}>
              <div style={{ maxWidth: 960, margin: '0 auto', width: '100%', minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', marginBottom: 28, flexWrap: 'wrap', gap: 12 }}>
                  <h2 style={{ fontFamily: 'DM Serif Display, Georgia, serif', fontSize: isMobile ? 24 : 30, color: NAVY, fontWeight: 400, margin: 0 }}>Relatório Geral</h2>
                  {classAvg !== null && (
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: 10, color: MUTED, fontWeight: 700, letterSpacing: '0.08em', textTransform: 'uppercase', marginBottom: 4 }}>Média geral</div>
                      <div style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: 26, fontWeight: 700, color: getRatingMeta(classAvg).color, lineHeight: 1 }}>{classAvg.toFixed(2)}</div>
                    </div>
                  )}
                </div>

                <div style={{ backgroundColor: WHITE, border: `1.5px solid ${BORDER}`, borderRadius: 14, padding: isMobile ? 14 : '14px 18px', marginBottom: 24, display: 'flex', alignItems: isMobile ? 'stretch' : 'center', flexDirection: isMobile ? 'column' : 'row', gap: 12 }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 13, fontWeight: 600, color: TEXT }}>Período da frequência</div>
                    <div style={{ fontSize: 11, color: MUTED, marginTop: 2 }}>A porcentagem considera todos os registros no intervalo.</div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <div>
                      <label style={{ display: 'block', fontSize: 10, color: MUTED, marginBottom: 4 }}>De</label>
                      <input type="date" value={reportDateFrom} max={reportDateTo} onChange={e => setReportDateFrom(e.target.value)} style={inputStyle()} />
                    </div>
                    <div>
                      <label style={{ display: 'block', fontSize: 10, color: MUTED, marginBottom: 4 }}>Até</label>
                      <input type="date" value={reportDateTo} min={reportDateFrom} onChange={e => setReportDateTo(e.target.value)} style={inputStyle()} />
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 26 }}>
                  {Object.keys(reportTree).sort(cmpKey).map(turma => {
                    const turmaOpen = !!reportExpandedTurmas[turma]
                    const turmaCount = Object.values(reportTree[turma]).reduce((total, groupStudents) => total + groupStudents.length, 0)
                    return (
                    <section key={turma} style={{ backgroundColor: turmaOpen ? '#F6F7FC' : WHITE, border: `1.5px solid ${BORDER}`, borderRadius: 14, overflow: 'hidden' }}>
                      <button
                        onClick={() => setReportExpandedTurmas(current => ({ ...current, [turma]: !turmaOpen }))}
                        aria-expanded={turmaOpen}
                        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: isMobile ? '12px 14px' : '14px 18px', border: 'none', backgroundColor: WHITE, cursor: 'pointer', textAlign: 'left' }}
                      >
                        <span style={{ color: MUTED, fontSize: 18, transform: turmaOpen ? 'rotate(90deg)' : 'rotate(0)', transition: 'transform 0.15s' }}>›</span>
                        <span style={{ flex: 1, fontFamily: 'DM Serif Display, Georgia, serif', fontSize: 20, color: NAVY }}>{turma}</span>
                        <span style={{ fontSize: 11, color: MUTED }}>{turmaCount} alunos</span>
                      </button>
                      {turmaOpen && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '0 10px 10px' }}>
                        {Object.keys(reportTree[turma]).sort(cmpKey).map(grupo => {
                          const groupKey = `${turma}::${grupo}`
                          const grupoOpen = !!reportExpandedGrupos[groupKey]
                          return (
                          <div key={grupo} style={{ backgroundColor: WHITE, border: `1px solid ${BORDER}`, borderRadius: 11, overflow: 'hidden' }}>
                            <button
                              onClick={() => setReportExpandedGrupos(current => ({ ...current, [groupKey]: !grupoOpen }))}
                              aria-expanded={grupoOpen}
                              style={{ width: '100%', padding: '10px 14px', backgroundColor: '#F6F7FC', border: 'none', borderBottom: grupoOpen ? `1px solid ${BORDER}` : 'none', display: 'flex', gap: 8, alignItems: 'center', cursor: 'pointer', textAlign: 'left' }}
                            >
                              <span style={{ color: MUTED, fontSize: 15, transform: grupoOpen ? 'rotate(90deg)' : 'rotate(0)', transition: 'transform 0.15s' }}>›</span>
                              <span style={{ flex: 1, fontSize: 12, fontWeight: 700, color: '#44456F' }}>{grupo}</span>
                              <span style={{ fontSize: 10, color: MUTED }}>{reportTree[turma][grupo].length} alunos</span>
                            </button>
                            {grupoOpen && reportTree[turma][grupo].map((s, index) => {
                              const ev = evals[s.id]
                              const avg = ev ? getAverage(ev.ratings) : null
                              const frequency = getAttendanceSummary(s.id)
                              return (
                                <div key={s.id} style={{ padding: isMobile ? 14 : '14px 16px', borderBottom: index < reportTree[turma][grupo].length - 1 ? `1px solid ${BORDER}` : 'none' }}>
                                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, flexWrap: isMobile ? 'wrap' : 'nowrap' }}>
                                    <Initials text={s.initials} />
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                      <div style={{ fontSize: 14, fontWeight: 600, color: TEXT, wordBreak: 'break-word' }}>{s.name}</div>
                                      <div style={{ fontSize: 11, color: MUTED, marginTop: 2 }}>
                                        {ev ? 'Avaliação registrada' : 'Sem avaliação registrada'}
                                      </div>
                                    </div>
                                    <div style={isMobile ? { display: 'flex', gap: 22, width: '100%', paddingTop: 8, borderTop: `1px dashed ${BORDER}` } : { display: 'flex', gap: 16, flexShrink: 0 }}>
                                      <div style={{ textAlign: 'right' }}>
                                        <div style={{ fontSize: 9, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Frequência</div>
                                        <div style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: 16, fontWeight: 700, color: frequency.percentage === null ? MUTED : frequency.percentage >= 75 ? OK : WARN, marginTop: 2 }}>
                                          {frequency.percentage === null ? '—' : `${frequency.percentage.toFixed(0)}%`}
                                        </div>
                                        <div style={{ fontSize: 9, color: MUTED }}>{frequency.total ? `${frequency.present}/${frequency.total} presenças` : 'Sem registros'}</div>
                                      </div>
                                      {avg !== null && (
                                        <div style={{ textAlign: 'right' }}>
                                          <div style={{ fontSize: 9, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Média</div>
                                          <div style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: 18, fontWeight: 700, color: getRatingMeta(avg).color, marginTop: 1 }}>{avg.toFixed(1)}</div>
                                        </div>
                                      )}
                                    </div>
                                  </div>

                                  {ev && (
                                    <>
                                      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : `repeat(${Math.min(skills.length, 6)}, 1fr)`, gap: 7, marginTop: 12 }}>
                                        {skills.map(skill => {
                                          const rating = ev.ratings[skill.id]
                                          if (!rating) return null
                                          const meta = getRatingMeta(rating)
                                          return (
                                            <div key={skill.id} style={{ backgroundColor: meta.bg, borderRadius: 8, padding: '7px 9px' }}>
                                              <div style={{ fontSize: 9, fontWeight: 600, color: meta.color, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{skill.label}</div>
                                              <div style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: 15, fontWeight: 700, color: meta.color, marginTop: 2 }}>{rating}</div>
                                            </div>
                                          )
                                        })}
                                      </div>
                                      {gradeSchemes.length > 0 && (
                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 10 }}>
                                          {gradeSchemes.map(sc => {
                                            const r = computeScheme(sc, ev.ratings)
                                            return r.final === null ? null : (
                                              <span key={sc.id} style={{ fontSize: 11, padding: '4px 9px', borderRadius: 9999, backgroundColor: '#EEF0F9', color: NAVY, fontWeight: 600 }}>
                                                {sc.name}: {fmtGrade(r.final)}/{sc.max}{r.complete ? '' : ' (parcial)'}
                                              </span>
                                            )
                                          })}
                                        </div>
                                      )}
                                      <div style={isMobile ? { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 7, marginTop: 10 } : { display: 'flex', justifyContent: 'flex-end', gap: 7, marginTop: 10 }}>
                                        <button onClick={() => handleSharePdf(s)} style={{ padding: '7px 10px', borderRadius: 8, border: `1px solid ${BORDER}`, backgroundColor: WHITE, color: NAVY, fontSize: 10, fontWeight: 600, cursor: 'pointer' }}>Compartilhar PDF</button>
                                        <button onClick={() => handleEmailReport(s)} disabled={!isEmail(s.email)} title={isEmail(s.email) ? `Enviar para ${s.email}` : 'Cadastre o e-mail do aluno para enviar'} style={{ padding: '7px 10px', borderRadius: 8, border: 'none', backgroundColor: TEAL, color: WHITE, fontSize: 10, fontWeight: 600, cursor: isEmail(s.email) ? 'pointer' : 'not-allowed', opacity: isEmail(s.email) ? 1 : 0.4 }}>Enviar e-mail</button>
                                      </div>
                                    </>
                                  )}
                                </div>
                              )
                            })}
                          </div>
                          )
                        })}
                      </div>
                      )}
                    </section>
                    )
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ════ ACTIVITIES ════ */}
          {view === 'activities' && (
            <div style={{ padding: isMobile ? '24px 14px 80px' : '40px 40px 80px' }}>
              <div style={{ maxWidth: 760, margin: '0 auto' }}>
                <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 12, marginBottom: 24 }}>
                  <div>
                    <h2 style={{ fontFamily: 'DM Serif Display, Georgia, serif', fontSize: isMobile ? 24 : 30, color: NAVY, fontWeight: 400, margin: 0 }}>Atividades</h2>
                    <div style={{ fontSize: 13, color: MUTED, marginTop: 5 }}>Acompanhe quais atividades já foram realizadas com cada grupo.</div>
                  </div>
                  {!addingActivity && (
                    <button onClick={() => setAddingActivity(true)} style={{ padding: '9px 14px', borderRadius: 9, border: 'none', backgroundColor: NAVY, color: WHITE, fontSize: 12, fontWeight: 600, cursor: 'pointer', flexShrink: 0 }}>
                      Nova atividade
                    </button>
                  )}
                </div>

                {addingActivity && (
                  <div style={{ backgroundColor: WHITE, border: `1.5px solid ${TEAL}`, borderRadius: 14, padding: isMobile ? 16 : 20, marginBottom: 16 }}>
                    <div style={{ fontSize: 14, fontWeight: 600, color: NAVY, marginBottom: 14 }}>Adicionar atividade</div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
                      <div>
                        <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#44456F', marginBottom: 5 }}>Nome da atividade *</label>
                        <input autoFocus type="text" value={activityForm.name} onChange={e => setActivityForm(current => ({ ...current, name: e.target.value }))} placeholder="Ex: Discussão de caso clínico" onFocus={focusBorder} onBlur={blurBorder} style={inputStyle()} />
                      </div>
                      <div>
                        <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#44456F', marginBottom: 5 }}>Descrição</label>
                        <input type="text" value={activityForm.description} onChange={e => setActivityForm(current => ({ ...current, description: e.target.value }))} placeholder="Detalhes ou objetivo da atividade" onFocus={focusBorder} onBlur={blurBorder} style={inputStyle()} />
                      </div>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
                      <button onClick={() => { setAddingActivity(false); setActivityForm({ name: '', description: '' }) }} style={{ padding: '8px 13px', borderRadius: 8, border: `1px solid ${BORDER}`, backgroundColor: WHITE, color: '#62649A', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>Cancelar</button>
                      <button onClick={handleAddActivity} disabled={!activityForm.name.trim()} style={{ padding: '8px 16px', borderRadius: 8, border: 'none', backgroundColor: NAVY, color: WHITE, fontSize: 12, fontWeight: 600, cursor: activityForm.name.trim() ? 'pointer' : 'not-allowed', opacity: activityForm.name.trim() ? 1 : 0.4 }}>Adicionar</button>
                    </div>
                  </div>
                )}

                {activities.length === 0 ? (
                  <div style={{ textAlign: 'center', backgroundColor: WHITE, border: `1.5px dashed ${BORDER}`, borderRadius: 14, padding: '48px 20px' }}>
                    <div style={{ width: 44, height: 44, borderRadius: 12, margin: '0 auto 13px', backgroundColor: '#E3E8F8', color: TEAL, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'JetBrains Mono, monospace', fontSize: 18, fontWeight: 700 }}>✓</div>
                    <div style={{ fontSize: 14, fontWeight: 600, color: '#44456F' }}>Nenhuma atividade cadastrada</div>
                    <div style={{ fontSize: 12, color: MUTED, marginTop: 5 }}>Adicione uma atividade para acompanhar sua realização por grupo.</div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                    {activities.map(activity => {
                      const groupKeys = Object.keys(reportTree).flatMap(turma => Object.keys(reportTree[turma]).map(grupo => `${turma}::${grupo}`))
                      const completed = groupKeys.filter(groupKey => activityCompletion[activity.id]?.[groupKey]).length
                      const percentage = groupKeys.length ? (completed / groupKeys.length) * 100 : 0
                      const isOpen = !!openActivities[activity.id]
                      return (
                        <div key={activity.id} style={{ backgroundColor: WHITE, border: `1.5px solid ${BORDER}`, borderRadius: 14, overflow: 'hidden' }}>
                          <div style={{ padding: isMobile ? 14 : '15px 18px', borderBottom: isOpen ? `1px solid ${BORDER}` : 'none' }}>
                            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                              <button type="button" aria-expanded={isOpen} onClick={() => setOpenActivities(p => ({ ...p, [activity.id]: !p[activity.id] }))} style={{ flex: 1, minWidth: 0, display: 'flex', gap: 10, alignItems: 'flex-start', textAlign: 'left', background: 'none', border: 'none', padding: 0, cursor: 'pointer', font: 'inherit' }}>
                                <span style={{ transform: isOpen ? 'rotate(90deg)' : 'none', transition: 'transform .15s', color: NAVY, fontSize: 14, lineHeight: '20px' }}>▸</span>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontSize: 15, fontWeight: 600, color: TEXT }}>{activity.name}</div>
                                {activity.description && <div style={{ fontSize: 12, color: MUTED, marginTop: 3 }}>{activity.description}</div>}
                              </div></button>
                              <div style={{ textAlign: 'right' }}>
                                <div style={{ fontFamily: 'JetBrains Mono, monospace', fontSize: 15, fontWeight: 700, color: percentage === 100 ? OK : TEAL }}>{completed}/{groupKeys.length}</div>
                                <div style={{ fontSize: 9, color: MUTED, marginTop: 2 }}>grupos concluídos</div>
                              </div>
                              <button onClick={() => deleteActivity(activity.id)} aria-label={`Remover ${activity.name}`} title="Remover atividade" style={{ border: 'none', backgroundColor: 'transparent', color: MUTED, fontSize: 18, lineHeight: 1, padding: 2, cursor: 'pointer' }}>×</button>
                            </div>
                            <div style={{ height: 4, borderRadius: 9999, backgroundColor: '#EEF0F9', overflow: 'hidden', marginTop: 12 }}>
                              <div style={{ height: '100%', width: `${percentage}%`, backgroundColor: percentage === 100 ? OK : TEAL, transition: 'width 0.2s' }} />
                            </div>
                          </div>

                          <div style={{ padding: isMobile ? 12 : '13px 18px', display: isOpen ? 'block' : 'none' }}>
                            {Object.keys(reportTree).sort(cmpKey).map(turma => (
                              <div key={turma} style={{ marginBottom: 12 }}>
                                <div style={{ fontSize: 10, fontWeight: 800, color: NAVY, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>{turma}</div>
                                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 6 }}>
                                  {Object.keys(reportTree[turma]).sort(cmpKey).map(grupo => {
                                    const groupKey = `${turma}::${grupo}`
                                    const checked = !!activityCompletion[activity.id]?.[groupKey]
                                    return (
                                      <label key={grupo} style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '9px 10px', borderRadius: 8, border: `1px solid ${checked ? SKY : BORDER}`, backgroundColor: checked ? OK_BG : '#F6F7FC', cursor: 'pointer' }}>
                                        <input type="checkbox" checked={checked} onChange={() => toggleActivityCompletion(activity.id, groupKey)} style={{ width: 16, height: 16, accentColor: NAVY, cursor: 'pointer' }} />
                                        <span style={{ flex: 1, fontSize: 12, fontWeight: 500, color: checked ? '#2F4577' : '#44456F' }}>{grupo}</span>
                                        <span style={{ fontSize: 10, color: MUTED }}>{reportTree[turma][grupo].length} alunos</span>
                                      </label>
                                    )
                                  })}
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ════ MANAGE ════ */}
          {view === 'manage' && (
            <div style={{ padding: isMobile ? '24px 14px 80px' : '40px 40px 80px' }}>
              <div style={{ maxWidth: 680, margin: '0 auto' }}>
                <h2 style={{ fontFamily: 'DM Serif Display, Georgia, serif', fontSize: isMobile ? 24 : 30, color: NAVY, fontWeight: 400, marginBottom: 6 }}>Configurações</h2>
                <p style={{ fontSize: 13, color: MUTED, marginBottom: 24 }}>Alunos, critérios, notas, modelo de e-mail e conta do professor</p>

                {/* Tabs */}
                <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, minmax(0, 1fr))' : 'repeat(3, minmax(0, 1fr))', gap: 8, marginBottom: 22, maxWidth: 560 }}>
                  {([['students', `Alunos (${students.length})`], ['criteria', `Critérios (${skills.length})`], ['grades', `Notas (${gradeSchemes.length})`], ['email', 'E-mail'], ['account', 'Conta']] as [MTab, string][]).map(([t, label]) => (
                    <button key={t} onClick={() => setMTab(t)} style={{
                      padding: '11px 8px', borderRadius: 10, border: `1.5px solid ${mTab === t ? NAVY : BORDER}`, cursor: 'pointer', width: '100%',
                      fontSize: 13, fontWeight: 500,
                      backgroundColor: mTab === t ? NAVY : WHITE,
                      color: mTab === t ? WHITE : NAVY,
                      boxShadow: mTab === t ? '0 2px 8px rgba(89,90,148,0.25)' : 'none',
                      transition: 'all 0.15s',
                    }}>
                      {label}
                    </button>
                  ))}
                </div>

                {/* ── Students tab ── */}
                {mTab === 'students' && (
                  <div>
                    {/* Import / Export toolbar */}
                    <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
                      <input ref={xlsxInputRef} type="file" accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv" onChange={handleImport} style={{ display: 'none' }} />
                      <button
                        onClick={() => xlsxInputRef.current?.click()}
                        style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, border: `1.5px solid ${BORDER}`, backgroundColor: WHITE, color: '#44456F', fontSize: 13, fontWeight: 500, cursor: 'pointer' }}
                      >
                        <span style={{ fontSize: 15 }}>⬆</span> Importar XLSX
                      </button>
                      <button
                        onClick={handleExport}
                        style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px', borderRadius: 8, border: `1.5px solid ${BORDER}`, backgroundColor: WHITE, color: '#44456F', fontSize: 13, fontWeight: 500, cursor: 'pointer' }}
                      >
                        <span style={{ fontSize: 15 }}>⬇</span> Exportar XLSX
                      </button>
                      <div style={{ flex: 1, minWidth: 160, fontSize: 11, color: MUTED, display: 'flex', alignItems: 'center' }}>
                        Importar adiciona alunos novos. Use a coluna “Email”. Exportar inclui notas e observações.
                      </div>
                    </div>

                    {/* Add form */}
                    {addingStudent ? (
                      <div style={{ backgroundColor: WHITE, border: `1.5px solid ${TEAL}`, borderRadius: 14, padding: 20, marginBottom: 14 }}>
                        <div style={{ fontSize: 14, fontWeight: 600, color: NAVY, marginBottom: 14 }}>Novo Aluno</div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                          <div>
                            <label style={{ fontSize: 12, fontWeight: 600, color: '#44456F', display: 'block', marginBottom: 5 }}>Nome completo *</label>
                            <input autoFocus type="text" value={studentForm.name} onChange={e => setStudentForm(f => ({ ...f, name: e.target.value }))} placeholder="Nome completo do aluno" onFocus={focusBorder} onBlur={blurBorder} style={inputStyle()} />
                          </div>
                          <div>
                            <label style={{ fontSize: 12, fontWeight: 600, color: '#44456F', display: 'block', marginBottom: 5 }}>E-mail</label>
                            <input type="email" value={studentForm.email} onChange={e => setStudentForm(f => ({ ...f, email: e.target.value }))} placeholder="aluno@exemplo.com" onFocus={focusBorder} onBlur={blurBorder} style={inputStyle()} />
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                            <div>
                              <label style={{ fontSize: 12, fontWeight: 600, color: '#44456F', display: 'block', marginBottom: 5 }}>Turma</label>
                              <input type="text" list="turmas-add" value={studentForm.turma} onChange={e => setStudentForm(f => ({ ...f, turma: e.target.value }))} placeholder="Ex: MED-2025A" onFocus={focusBorder} onBlur={blurBorder} style={inputStyle()} />
                              <datalist id="turmas-add">{turmas.map(t => <option key={t} value={t} />)}</datalist>
                            </div>
                            <div>
                              <label style={{ fontSize: 12, fontWeight: 600, color: '#44456F', display: 'block', marginBottom: 5 }}>Grupo</label>
                              <input type="text" list="grupos-add" value={studentForm.grupo} onChange={e => setStudentForm(f => ({ ...f, grupo: e.target.value }))} placeholder="Ex: Grupo 1" onFocus={focusBorder} onBlur={blurBorder} style={inputStyle()} />
                              <datalist id="grupos-add">{grupos.map(g => <option key={g} value={g} />)}</datalist>
                            </div>
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 8, marginTop: 14, justifyContent: 'flex-end' }}>
                          <button onClick={() => { setAddingStudent(false); setStudentForm({ name: '', email: '', turma: '', grupo: '' }) }} style={{ padding: '8px 15px', borderRadius: 8, border: `1.5px solid ${BORDER}`, backgroundColor: 'transparent', color: '#62649A', fontSize: 13, fontWeight: 500, cursor: 'pointer' }}>Cancelar</button>
                          <button onClick={handleAddStudent} disabled={!studentForm.name.trim()} style={{ padding: '8px 20px', borderRadius: 8, border: 'none', backgroundColor: NAVY, color: WHITE, fontSize: 13, fontWeight: 600, cursor: studentForm.name.trim() ? 'pointer' : 'not-allowed', opacity: studentForm.name.trim() ? 1 : 0.5 }}>Adicionar</button>
                        </div>
                      </div>
                    ) : (
                      <button onClick={() => setAddingStudent(true)} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '10px 18px', borderRadius: 10, border: `1.5px dashed ${BORDER}`, backgroundColor: 'transparent', color: '#62649A', fontSize: 14, fontWeight: 500, cursor: 'pointer', width: '100%', marginBottom: 14, transition: 'all 0.15s' }}>
                        <span style={{ fontSize: 18, lineHeight: 1 }}>+</span> Adicionar Aluno
                      </button>
                    )}

                    {students.length === 0 && <div style={{ fontSize: 13, color: MUTED, textAlign: 'center', padding: '24px 0' }}>Nenhum aluno cadastrado.</div>}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                      {Object.keys(reportTree).sort(cmpKey).map(turma => (
                        <div key={turma}>
                          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, padding: '0 2px 6px', marginBottom: 8, borderBottom: `2px solid ${NAVY}` }}>
                            <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.08em', color: NAVY, textTransform: 'uppercase' }}>{turma}</span>
                            <span style={{ fontSize: 11, color: MUTED }}>{Object.values(reportTree[turma]).reduce((t, l) => t + l.length, 0)} alunos</span>
                          </div>
                          {Object.keys(reportTree[turma]).sort(cmpKey).map(grupo => (
                            <div key={grupo} style={{ marginBottom: 12 }}>
                              <div style={{ fontSize: 11, fontWeight: 700, color: TEAL, margin: '0 2px 6px', display: 'flex', justifyContent: 'space-between' }}>
                                <span>{grupo}</span><span style={{ color: MUTED, fontWeight: 500 }}>{reportTree[turma][grupo].length}</span>
                              </div>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                      {reportTree[turma][grupo].map(s => (
                        <div key={s.id} style={{ backgroundColor: WHITE, border: `1.5px solid ${BORDER}`, borderRadius: 12, overflow: 'hidden' }}>
                          {editStudentId === s.id ? (
                            <div style={{ padding: 15 }}>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                                <input autoFocus type="text" value={editStudentForm.name} onChange={e => setEditStudentForm(f => ({ ...f, name: e.target.value }))} style={{ ...inputStyle(), border: `1.5px solid ${TEAL}` }} />
                                <input type="email" value={editStudentForm.email} onChange={e => setEditStudentForm(f => ({ ...f, email: e.target.value }))} placeholder="E-mail do aluno" onFocus={focusBorder} onBlur={blurBorder} style={{ ...inputStyle(), padding: '8px 12px' }} />
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 9 }}>
                                  <input type="text" list="turmas-edit" value={editStudentForm.turma} onChange={e => setEditStudentForm(f => ({ ...f, turma: e.target.value }))} placeholder="Turma" onFocus={focusBorder} onBlur={blurBorder} style={{ ...inputStyle(), padding: '8px 12px' }} />
                                  <input type="text" list="grupos-edit" value={editStudentForm.grupo} onChange={e => setEditStudentForm(f => ({ ...f, grupo: e.target.value }))} placeholder="Grupo" onFocus={focusBorder} onBlur={blurBorder} style={{ ...inputStyle(), padding: '8px 12px' }} />
                                </div>
                                <datalist id="turmas-edit">{turmas.map(t => <option key={t} value={t} />)}</datalist>
                                <datalist id="grupos-edit">{grupos.map(g => <option key={g} value={g} />)}</datalist>
                              </div>
                              <div style={{ display: 'flex', gap: 7, marginTop: 11, justifyContent: 'flex-end' }}>
                                <button onClick={() => setEditStudentId(null)} style={{ padding: '7px 13px', borderRadius: 7, border: `1.5px solid ${BORDER}`, backgroundColor: 'transparent', color: '#62649A', fontSize: 12, fontWeight: 500, cursor: 'pointer' }}>Cancelar</button>
                                <button onClick={saveEditStudent} style={{ padding: '7px 15px', borderRadius: 7, border: 'none', backgroundColor: NAVY, color: WHITE, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>Salvar</button>
                              </div>
                            </div>
                          ) : (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '10px 12px', flexWrap: 'wrap' }}>
                              <Initials text={s.initials} />
                              <div style={{ flex: '1 1 150px', minWidth: 0 }}>
                                <div style={{ fontSize: 14, fontWeight: 500, color: TEXT, wordBreak: 'break-word' }}>{s.name}</div>
                                {s.email && <div style={{ fontSize: 11, color: MUTED, marginTop: 1 }}>{s.email}</div>}
                              </div>
                              {evals[s.id] && <div style={{ fontSize: 11, color: OK, fontWeight: 600, flexShrink: 0 }}>Avaliado</div>}
                              <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                                <button onClick={() => startEditStudent(s.id)} style={{ padding: '5px 10px', borderRadius: 7, border: `1.5px solid ${BORDER}`, backgroundColor: 'transparent', color: '#62649A', fontSize: 12, cursor: 'pointer', fontWeight: 500 }}>Editar</button>
                                <button onClick={() => deleteStudent(s.id)} style={{ padding: '5px 10px', borderRadius: 7, border: '1.5px solid #E49F65', backgroundColor: WARN_BG, color: WARN, fontSize: 12, cursor: 'pointer', fontWeight: 500 }}>Remover</button>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* ── Email template tab ── */}
                {mTab === 'email' && (
                  <div>
                    <div style={{ backgroundColor: WHITE, border: `1.5px solid ${BORDER}`, borderRadius: 14, padding: isMobile ? 16 : 20 }}>
                      <div style={{ fontSize: 14, fontWeight: 600, color: NAVY, marginBottom: 4 }}>Modelo da mensagem</div>
                      <div style={{ fontSize: 12, color: MUTED, lineHeight: 1.5, marginBottom: 18 }}>
                        Personalize o conteúdo que será aberto no cliente de e-mail ao enviar um relatório.
                      </div>

                      <div style={{ marginBottom: 14 }}>
                        <label style={{ fontSize: 12, fontWeight: 600, color: '#44456F', display: 'block', marginBottom: 5 }}>Assunto</label>
                        <input
                          type="text"
                          value={emailTemplateDraft.subject}
                          onChange={e => setEmailTemplateDraft(current => ({ ...current, subject: e.target.value }))}
                          onFocus={focusBorder}
                          onBlur={blurBorder}
                          style={inputStyle()}
                        />
                      </div>

                      <div>
                        <label style={{ fontSize: 12, fontWeight: 600, color: '#44456F', display: 'block', marginBottom: 5 }}>Mensagem</label>
                        <textarea
                          value={emailTemplateDraft.body}
                          onChange={e => setEmailTemplateDraft(current => ({ ...current, body: e.target.value }))}
                          onFocus={focusBorder}
                          onBlur={blurBorder}
                          rows={14}
                          style={{ width: '100%', borderRadius: 10, border: `1.5px solid ${BORDER}`, padding: '11px 12px', fontSize: 13, color: TEXT, resize: 'vertical', fontFamily: 'Inter, system-ui, sans-serif', lineHeight: 1.55, outline: 'none', boxSizing: 'border-box' }}
                        />
                      </div>

                      <div style={{ marginTop: 14, padding: '12px 14px', borderRadius: 10, backgroundColor: '#F6F7FC', border: `1px solid ${BORDER}` }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: '#62649A', marginBottom: 7, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Campos disponíveis</div>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                          {['{nome}', '{primeiro_nome}', '{turma}', '{grupo}', '{notas}', '{media}', '{observacoes}', '{frequencia}', '{notas_calculadas}', '{professor}'].map(field => (
                            <span key={field} style={{ padding: '4px 7px', borderRadius: 6, backgroundColor: WHITE, border: `1px solid ${BORDER}`, color: NAVY, fontFamily: 'JetBrains Mono, monospace', fontSize: 10 }}>
                              {field}
                            </span>
                          ))}
                        </div>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 14 }}>
                        <button
                          onClick={() => setEmailTemplateDraft(DEFAULT_EMAIL_TEMPLATE)}
                          style={{ padding: '8px 14px', borderRadius: 8, border: `1.5px solid ${BORDER}`, backgroundColor: WHITE, color: '#62649A', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                        >
                          Restaurar modelo padrão
                        </button>
                        <button
                          onClick={() => setEmailTemplate(emailTemplateDraft)}
                          disabled={isEmailTemplateSaved}
                          style={{ padding: '8px 18px', borderRadius: 8, border: 'none', backgroundColor: isEmailTemplateSaved ? OK : NAVY, color: WHITE, fontSize: 12, fontWeight: 600, cursor: isEmailTemplateSaved ? 'default' : 'pointer', opacity: isEmailTemplateSaved ? 0.75 : 1 }}
                        >
                          {isEmailTemplateSaved ? 'Modelo salvo' : 'Salvar modelo'}
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* ── Criteria tab ── */}
                {mTab === 'grades' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div style={{ fontSize: 12, color: MUTED, lineHeight: 1.5 }}>
                      Cada nota agrupa os critérios em <b>campos</b>. A nota do campo é a média dos critérios avaliados nele; a nota final é a média dos campos.
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                      {[['Nota Formativa', 5], ['Nota Formativa Internato', 7]].map(([nm, n]) => (
                        <button key={nm as string} onClick={() => setGradeSchemes(p => [...p, makeScheme(nm as string, n as number, skills.map(s => s.id))])} style={{ padding: '8px 12px', borderRadius: 9, border: `1.5px solid ${NAVY}`, backgroundColor: WHITE, color: NAVY, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>+ {nm} ({n} campos)</button>
                      ))}
                      <button onClick={() => setGradeSchemes(p => [...p, makeScheme('Nova nota', 3, skills.map(s => s.id))])} style={{ padding: '8px 12px', borderRadius: 9, border: 'none', backgroundColor: NAVY, color: WHITE, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>+ Nota personalizada</button>
                    </div>
                    {gradeSchemes.length === 0 && <div style={{ fontSize: 13, color: MUTED, padding: '18px 0', textAlign: 'center' }}>Nenhuma nota criada. Os critérios são distribuídos igualmente entre os campos; ajuste depois.</div>}
                    {gradeSchemes.map(sc => {
                      const assigned = new Set(sc.fields.flatMap(f => f.skillIds))
                      const free = skills.filter(s => !assigned.has(s.id)).length
                      return (
                        <div key={sc.id} style={{ backgroundColor: WHITE, border: `1.5px solid ${BORDER}`, borderRadius: 14, padding: 14 }}>
                          <div style={{ display: 'flex', gap: 8, marginBottom: 10 }}>
                            <input value={sc.name} onChange={e => patchScheme(sc.id, x => ({ ...x, name: e.target.value }))} style={{ ...inputStyle(), flex: 1, minWidth: 0, fontWeight: 600 }} />
                            <select value={sc.max} onChange={e => patchScheme(sc.id, x => ({ ...x, max: Number(e.target.value) as 5 | 10 }))} style={{ ...inputStyle(), width: 92 }} aria-label="Escala">
                              <option value={5}>0–5</option><option value={10}>0–10</option>
                            </select>
                          </div>
                          {sc.fields.map(f => (
                            <div key={f.id} style={{ border: `1px solid ${BORDER}`, borderRadius: 10, padding: 10, marginBottom: 8 }}>
                              <div style={{ display: 'flex', gap: 8, marginBottom: 8 }}>
                                <input value={f.name} onChange={e => patchScheme(sc.id, x => ({ ...x, fields: x.fields.map(y => (y.id === f.id ? { ...y, name: e.target.value } : y)) }))} style={{ ...inputStyle(), flex: 1, minWidth: 0 }} />
                                <button onClick={() => patchScheme(sc.id, x => ({ ...x, fields: x.fields.filter(y => y.id !== f.id) }))} disabled={sc.fields.length <= 1} aria-label="Remover campo" style={{ width: 36, borderRadius: 8, border: `1.5px solid ${BORDER}`, backgroundColor: WHITE, color: WARN, cursor: 'pointer', opacity: sc.fields.length <= 1 ? 0.35 : 1 }}>✕</button>
                              </div>
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                                {skills.map(s => {
                                  const here = f.skillIds.includes(s.id)
                                  const elsewhere = !here && assigned.has(s.id)
                                  return (
                                    <button key={s.id} onClick={() => assignSkill(sc.id, f.id, s.id)} style={{ padding: '4px 9px', borderRadius: 9999, fontSize: 11, cursor: 'pointer', border: `1.5px ${elsewhere ? 'dashed' : 'solid'} ${here ? NAVY : BORDER}`, backgroundColor: here ? NAVY : WHITE, color: here ? WHITE : MUTED, opacity: elsewhere ? 0.55 : 1 }}>{s.label}</button>
                                  )
                                })}
                              </div>
                            </div>
                          ))}
                          {free > 0 && <div style={{ fontSize: 11, color: WARN, marginBottom: 8 }}>{free} critério(s) sem campo — não entram no cálculo.</div>}
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                            <button onClick={() => patchScheme(sc.id, x => ({ ...x, fields: [...x.fields, { id: `f_${rid()}`, name: `Campo ${x.fields.length + 1}`, skillIds: [] }] }))} style={{ padding: '7px 11px', borderRadius: 8, border: `1.5px solid ${BORDER}`, backgroundColor: WHITE, color: NAVY, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>+ Campo</button>
                            <button onClick={() => redistribute(sc.id)} style={{ padding: '7px 11px', borderRadius: 8, border: `1.5px solid ${BORDER}`, backgroundColor: WHITE, color: NAVY, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>Redistribuir igualmente</button>
                            <button onClick={() => setGradeSchemes(p => p.filter(x => x.id !== sc.id))} style={{ marginLeft: 'auto', padding: '7px 11px', borderRadius: 8, border: `1.5px solid ${WARN_SOFT}`, backgroundColor: WARN_BG, color: WARN, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>Excluir nota</button>
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}

                {mTab === 'account' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div style={{ backgroundColor: WHITE, border: `1.5px solid ${BORDER}`, borderRadius: 14, padding: 16 }}>
                      <div style={{ fontSize: 11, color: MUTED, textTransform: 'uppercase', letterSpacing: '0.06em' }}>Professor responsável</div>
                      <div style={{ fontSize: 17, fontWeight: 600, color: NAVY, marginTop: 4 }}>{user.name}</div>
                      <div style={{ fontSize: 12, color: MUTED }}>@{user.username}</div>
                      <button onClick={onLogout} style={{ marginTop: 12, padding: '9px 14px', borderRadius: 9, border: 'none', backgroundColor: NAVY, color: WHITE, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>Sair / trocar de professor</button>
                    </div>
                    <div style={{ backgroundColor: WHITE, border: `1.5px solid ${BORDER}`, borderRadius: 14, padding: 16 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: TEXT, marginBottom: 10 }}>Alterar senha</div>
                      <input type="password" value={pwCurrent} onChange={e => setPwCurrent(e.target.value)} placeholder="Senha atual" style={{ ...inputStyle(), width: '100%', marginBottom: 8 }} />
                      <input type="password" value={pwNew} onChange={e => setPwNew(e.target.value)} placeholder="Nova senha" style={{ ...inputStyle(), width: '100%', marginBottom: 10 }} />
                      <button onClick={async () => { const err = await onChangePassword(pwCurrent, pwNew); notify(err ?? 'Senha alterada.'); if (!err) { setPwCurrent(''); setPwNew('') } }} disabled={!pwCurrent || !pwNew} style={{ padding: '9px 14px', borderRadius: 9, border: 'none', backgroundColor: TEAL, color: WHITE, fontSize: 13, fontWeight: 600, cursor: 'pointer', opacity: !pwCurrent || !pwNew ? 0.45 : 1 }}>Salvar nova senha</button>
                    </div>
                    <div style={{ backgroundColor: WARN_BG, border: `1.5px solid ${WARN_SOFT}`, borderRadius: 14, padding: 16 }}>
                      {!showDelete ? (
                        <button onClick={() => setShowDelete(true)} style={{ background: 'none', border: 'none', color: WARN, fontSize: 13, fontWeight: 600, cursor: 'pointer', padding: 0 }}>Excluir este professor e todos os seus dados…</button>
                      ) : (
                        <>
                          <div style={{ fontSize: 12, color: WARN, marginBottom: 8 }}>Apaga alunos, avaliações, presenças e atividades deste professor. Não há como desfazer.</div>
                          <input type="password" value={delPw} onChange={e => setDelPw(e.target.value)} placeholder="Confirme com a senha" style={{ ...inputStyle(), width: '100%', marginBottom: 8 }} />
                          <button onClick={async () => { const err = await onDeleteUser(delPw); if (err) notify(err) }} disabled={!delPw} style={{ padding: '9px 14px', borderRadius: 9, border: 'none', backgroundColor: WARN, color: WHITE, fontSize: 13, fontWeight: 600, cursor: 'pointer', opacity: delPw ? 1 : 0.45 }}>Excluir definitivamente</button>
                        </>
                      )}
                    </div>
                  </div>
                )}

                {mTab === 'criteria' && (
                  <div>
                    <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
                      <input ref={skillsXlsxInputRef} type="file" accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv" onChange={handleImportSkills} style={{ display: 'none' }} />
                      <button
                        onClick={() => skillsXlsxInputRef.current?.click()}
                        style={{ display: 'flex', alignItems: 'center', padding: '8px 14px', borderRadius: 8, border: `1.5px solid ${BORDER}`, backgroundColor: WHITE, color: '#44456F', fontSize: 13, fontWeight: 500, cursor: 'pointer' }}
                      >
                        Importar critérios XLSX
                      </button>
                      <button
                        onClick={handleExportSkills}
                        style={{ display: 'flex', alignItems: 'center', padding: '8px 14px', borderRadius: 8, border: `1.5px solid ${BORDER}`, backgroundColor: WHITE, color: '#44456F', fontSize: 13, fontWeight: 500, cursor: 'pointer' }}
                      >
                        Exportar critérios XLSX
                      </button>
                      <div style={{ flex: 1, minWidth: 160, fontSize: 11, color: MUTED, display: 'flex', alignItems: 'center' }}>
                        Use as colunas “Critério” e “Descrição”.
                      </div>
                    </div>

                    {addingSkill ? (
                      <div style={{ backgroundColor: WHITE, border: `1.5px solid ${TEAL}`, borderRadius: 14, padding: 20, marginBottom: 14 }}>
                        <div style={{ fontSize: 14, fontWeight: 600, color: NAVY, marginBottom: 14 }}>Novo Critério</div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                          <div>
                            <label style={{ fontSize: 12, fontWeight: 600, color: '#44456F', display: 'block', marginBottom: 5 }}>Nome do Critério *</label>
                            <input autoFocus type="text" value={skillForm.label} onChange={e => setSkillForm(f => ({ ...f, label: e.target.value }))} placeholder="Ex: Segurança do Paciente" onFocus={focusBorder} onBlur={blurBorder} style={inputStyle()} />
                          </div>
                          <div>
                            <label style={{ fontSize: 12, fontWeight: 600, color: '#44456F', display: 'block', marginBottom: 5 }}>Descrição</label>
                            <input type="text" value={skillForm.description} onChange={e => setSkillForm(f => ({ ...f, description: e.target.value }))} placeholder="Breve descrição do que é avaliado neste critério" onFocus={focusBorder} onBlur={blurBorder} style={inputStyle()} />
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 8, marginTop: 14, justifyContent: 'flex-end' }}>
                          <button onClick={() => { setAddingSkill(false); setSkillForm({ label: '', description: '' }) }} style={{ padding: '8px 15px', borderRadius: 8, border: `1.5px solid ${BORDER}`, backgroundColor: 'transparent', color: '#62649A', fontSize: 13, fontWeight: 500, cursor: 'pointer' }}>Cancelar</button>
                          <button onClick={handleAddSkill} disabled={!skillForm.label.trim()} style={{ padding: '8px 20px', borderRadius: 8, border: 'none', backgroundColor: NAVY, color: WHITE, fontSize: 13, fontWeight: 600, cursor: skillForm.label.trim() ? 'pointer' : 'not-allowed', opacity: skillForm.label.trim() ? 1 : 0.5 }}>Adicionar</button>
                        </div>
                      </div>
                    ) : (
                      <button onClick={() => setAddingSkill(true)} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: '10px 18px', borderRadius: 10, border: `1.5px dashed ${BORDER}`, backgroundColor: 'transparent', color: '#62649A', fontSize: 14, fontWeight: 500, cursor: 'pointer', width: '100%', marginBottom: 14 }}>
                        <span style={{ fontSize: 18, lineHeight: 1 }}>+</span> Adicionar Critério
                      </button>
                    )}

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                      {skills.map((sk, i) => (
                        <div key={sk.id} style={{ backgroundColor: WHITE, border: `1.5px solid ${BORDER}`, borderRadius: 12, overflow: 'hidden' }}>
                          {editSkillId === sk.id ? (
                            <div style={{ padding: 15 }}>
                              <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
                                <input autoFocus type="text" value={editSkillForm.label} onChange={e => setEditSkillForm(f => ({ ...f, label: e.target.value }))} style={{ ...inputStyle(), border: `1.5px solid ${TEAL}` }} />
                                <input type="text" value={editSkillForm.description} onChange={e => setEditSkillForm(f => ({ ...f, description: e.target.value }))} placeholder="Descrição (opcional)" onFocus={focusBorder} onBlur={blurBorder} style={{ ...inputStyle(), padding: '8px 12px' }} />
                              </div>
                              <div style={{ display: 'flex', gap: 7, marginTop: 11, justifyContent: 'flex-end' }}>
                                <button onClick={() => setEditSkillId(null)} style={{ padding: '7px 13px', borderRadius: 7, border: `1.5px solid ${BORDER}`, backgroundColor: 'transparent', color: '#62649A', fontSize: 12, fontWeight: 500, cursor: 'pointer' }}>Cancelar</button>
                                <button onClick={saveEditSkill} style={{ padding: '7px 15px', borderRadius: 7, border: 'none', backgroundColor: NAVY, color: WHITE, fontSize: 12, fontWeight: 600, cursor: 'pointer' }}>Salvar</button>
                              </div>
                            </div>
                          ) : (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 11, padding: '11px 14px' }}>
                              <div style={{ width: 28, height: 28, borderRadius: 8, backgroundColor: '#EEF0F9', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 700, color: '#62649A', fontFamily: 'JetBrains Mono, monospace', flexShrink: 0 }}>
                                {i + 1}
                              </div>
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontSize: 14, fontWeight: 600, color: TEXT }}>{sk.label}</div>
                                {sk.description && <div style={{ fontSize: 12, color: MUTED, marginTop: 1 }}>{sk.description}</div>}
                              </div>
                              <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                                <button onClick={() => startEditSkill(sk.id)} style={{ padding: '5px 10px', borderRadius: 7, border: `1.5px solid ${BORDER}`, backgroundColor: 'transparent', color: '#62649A', fontSize: 12, cursor: 'pointer', fontWeight: 500 }}>Editar</button>
                                <button onClick={() => deleteSkill(sk.id)} disabled={skills.length <= 1} style={{ padding: '5px 10px', borderRadius: 7, border: '1.5px solid #E49F65', backgroundColor: WARN_BG, color: WARN, fontSize: 12, cursor: skills.length > 1 ? 'pointer' : 'not-allowed', fontWeight: 500, opacity: skills.length > 1 ? 1 : 0.4 }}>Remover</button>
                              </div>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>

                    <div style={{ marginTop: 14, padding: '11px 14px', borderRadius: 10, backgroundColor: '#F6F7FC', border: `1px solid ${BORDER}`, fontSize: 12, color: MUTED }}>
                      Ao remover um critério, as notas já atribuídas a ele serão excluídas de todas as avaliações salvas.
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

        </main>
      </div>
      {toast && (
        <div role="status" style={{ position: 'fixed', left: 16, right: 16, bottom: 'calc(20px + env(safe-area-inset-bottom, 0px))', zIndex: 100, margin: '0 auto', maxWidth: 420, padding: '12px 16px', borderRadius: 12, backgroundColor: NAVY, color: WHITE, fontSize: 13, fontWeight: 500, textAlign: 'center', boxShadow: '0 8px 24px rgba(0,0,0,0.25)' }}>
          {toast}
        </div>
      )}
    </div>
  )
}

// ── Contas de professores (neste aparelho) ───────────────────────────────────
const readJson = <T,>(key: string, fallback: T): T => {
  try { const raw = localStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : fallback } catch { return fallback }
}
const toHex = (buf: ArrayBufferLike) => Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('')
const newSalt = () => toHex(crypto.getRandomValues(new Uint8Array(16)).buffer)
async function hashPassword(password: string, salt: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle
  if (subtle) {
    const enc = new TextEncoder()
    const key = await subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits'])
    return toHex(await subtle.deriveBits({ name: 'PBKDF2', salt: enc.encode(salt), iterations: 100000, hash: 'SHA-256' }, key, 256))
  }
  let h = 5381
  const s = salt + password
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0
  return String(h)
}
const WORKSPACE_KEYS = ['students', 'skills', 'evals', 'drafts', 'attendance', 'activities', 'activityDone', 'emailTemplate', 'gradeSchemes']

function AuthScreen({ users, onLogin, onRegister }: {
  users: User[]
  onLogin: (username: string, password: string) => Promise<string | null>
  onRegister: (name: string, username: string, password: string) => Promise<string | null>
}) {
  const [mode, setMode] = useState<'login' | 'register'>(users.length ? 'login' : 'register')
  const [name, setName] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    setBusy(true); setError(null)
    const err = mode === 'login' ? await onLogin(username, password) : await onRegister(name, username, password)
    if (err) { setError(err); setBusy(false) }
  }
  const field = { ...inputStyle(), width: '100%', marginBottom: 12 } as React.CSSProperties
  const label = { display: 'block', fontSize: 12, fontWeight: 600, color: MUTED, marginBottom: 5 } as React.CSSProperties
  return (
    <div style={{ minHeight: '100vh', backgroundColor: BG, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ width: '100%', maxWidth: 380, backgroundColor: WHITE, border: `1.5px solid ${BORDER}`, borderRadius: 18, padding: 24, boxShadow: '0 8px 30px rgba(89,90,148,0.12)' }}>
        <div style={{ fontFamily: 'DM Serif Display, Georgia, serif', fontSize: 30, color: NAVY, marginBottom: 2 }}>MedEval</div>
        <div style={{ fontSize: 13, color: MUTED, marginBottom: 20 }}>
          {mode === 'login' ? 'Entre como professor responsável' : users.length ? 'Cadastrar outro professor neste aparelho' : 'Crie o primeiro professor deste aparelho'}
        </div>
        {mode === 'login' && users.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
            {users.map(u => (
              <button key={u.id} type="button" onClick={() => setUsername(u.username)} style={{ padding: '5px 10px', borderRadius: 9999, border: `1.5px solid ${username === u.username ? NAVY : BORDER}`, backgroundColor: username === u.username ? NAVY : WHITE, color: username === u.username ? WHITE : NAVY, fontSize: 12, fontWeight: 500, cursor: 'pointer' }}>{u.name}</button>
            ))}
          </div>
        )}
        {mode === 'register' && (<><label style={label}>Nome do professor</label><input style={field} value={name} onChange={e => setName(e.target.value)} placeholder="Ex.: Prof. Dr. Ricardo Almeida" /></>)}
        <label style={label}>Usuário</label>
        <input style={field} value={username} onChange={e => setUsername(e.target.value)} autoCapitalize="none" autoCorrect="off" placeholder="ex.: ralmeida" />
        <label style={label}>Senha</label>
        <input style={field} type="password" value={password} onChange={e => setPassword(e.target.value)} onKeyDown={e => e.key === 'Enter' && submit()} placeholder={mode === 'register' ? 'mínimo de 4 caracteres' : ''} />
        {error && <div role="alert" style={{ fontSize: 12, color: WARN, backgroundColor: WARN_BG, borderRadius: 8, padding: '8px 10px', marginBottom: 12 }}>{error}</div>}
        <button onClick={submit} disabled={busy} style={{ width: '100%', padding: '12px 0', borderRadius: 10, border: 'none', backgroundColor: NAVY, color: WHITE, fontSize: 14, fontWeight: 600, cursor: 'pointer', opacity: busy ? 0.6 : 1 }}>
          {mode === 'login' ? 'Entrar' : 'Criar professor e entrar'}
        </button>
        {users.length > 0 && (
          <button onClick={() => { setMode(mode === 'login' ? 'register' : 'login'); setError(null) }} style={{ width: '100%', marginTop: 10, background: 'none', border: 'none', color: TEAL, fontSize: 13, fontWeight: 600, cursor: 'pointer' }}>
            {mode === 'login' ? '+ Cadastrar outro professor' : 'Já tenho cadastro'}
          </button>
        )}
        <div style={{ fontSize: 11, color: MUTED, marginTop: 14, lineHeight: 1.5 }}>
          Os dados de cada professor ficam salvos só neste aparelho. Não há recuperação de senha.
        </div>
      </div>
    </div>
  )
}

export default function App() {
  const [users, setUsers] = useState<User[]>(() => readJson<User[]>('medeval:users', []))
  const [sessionId, setSessionId] = useState<string | null>(null)
  useEffect(() => { try { localStorage.setItem('medeval:users', JSON.stringify(users)) } catch { /* indisponível */ } }, [users])
  const user = users.find(u => u.id === sessionId) ?? null
  const setSession = (id: string | null) => setSessionId(id)
  useEffect(() => { try { localStorage.removeItem('medeval:session') } catch { /* indisponível */ } }, [])
  const find = (username: string) => users.find(u => u.username === username.trim().toLowerCase())

  const login = async (username: string, password: string) => {
    const u = find(username)
    if (!u || (await hashPassword(password, u.salt)) !== u.hash) return 'Usuário ou senha incorretos.'
    setSession(u.id); return null
  }
  const register = async (name: string, username: string, password: string) => {
    const uname = username.trim().toLowerCase()
    if (!name.trim()) return 'Informe o nome do professor.'
    if (!/^[a-z0-9._-]{3,}$/.test(uname)) return 'Usuário: mínimo de 3 letras, números, ponto, hífen ou sublinhado.'
    if (password.length < 4) return 'A senha precisa ter ao menos 4 caracteres.'
    if (find(uname)) return 'Este usuário já existe.'
    const salt = newSalt()
    const created: User = { id: `u${Date.now().toString(36)}${rid()}`, name: name.trim(), username: uname, salt, hash: await hashPassword(password, salt) }
    if (users.length === 0) {
      // dados salvos por versões anteriores (sem login) passam a pertencer ao primeiro professor
      try {
        WORKSPACE_KEYS.forEach(key => {
          const raw = localStorage.getItem(`medeval:${key}`)
          if (raw !== null) { localStorage.setItem(`medeval:${created.id}:${key}`, raw); localStorage.removeItem(`medeval:${key}`) }
        })
      } catch { /* indisponível */ }
    }
    setUsers(p => [...p, created]); setSession(created.id); return null
  }
  const changePassword = async (current: string, next: string) => {
    if (!user) return 'Sessão encerrada.'
    if ((await hashPassword(current, user.salt)) !== user.hash) return 'Senha atual incorreta.'
    if (next.length < 4) return 'A nova senha precisa ter ao menos 4 caracteres.'
    const salt = newSalt(); const hash = await hashPassword(next, salt)
    setUsers(p => p.map(u => (u.id === user.id ? { ...u, salt, hash } : u))); return null
  }
  const deleteUser = async (password: string) => {
    if (!user) return 'Sessão encerrada.'
    if ((await hashPassword(password, user.salt)) !== user.hash) return 'Senha incorreta.'
    try { WORKSPACE_KEYS.forEach(key => localStorage.removeItem(`medeval:${user.id}:${key}`)) } catch { /* indisponível */ }
    setUsers(p => p.filter(u => u.id !== user.id)); setSession(null); return null
  }

  if (!user) return <AuthScreen users={users} onLogin={login} onRegister={register} />
  return <Workspace key={user.id} user={user} onLogout={() => setSession(null)} onChangePassword={changePassword} onDeleteUser={deleteUser} />
}

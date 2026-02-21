'use client'

import React, { useState, useCallback, useRef, useEffect } from 'react'
import { callAIAgent } from '@/lib/aiAgent'
import { uploadAndTrainDocument, getDocuments } from '@/lib/ragKnowledgeBase'
import type { RAGDocument } from '@/lib/ragKnowledgeBase'
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { Switch } from '@/components/ui/switch'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Skeleton } from '@/components/ui/skeleton'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog'
import { Separator } from '@/components/ui/separator'
import {
  FiPlus, FiTrash2, FiChevronDown, FiChevronUp, FiEdit3, FiSend, FiCheck, FiX,
  FiDownload, FiSearch, FiRefreshCw, FiFileText, FiUsers,
  FiBarChart2, FiGrid, FiUpload, FiFolder, FiChevronRight, FiClipboard,
  FiSlack, FiMail, FiArrowLeft, FiLoader, FiCheckCircle, FiAlertCircle, FiClock
} from 'react-icons/fi'

// ==================== CONSTANTS ====================
const RAG_ID = '6999d91a3dc9e9e52827844e'
const AGENT_QUESTIONNAIRE = '6999d92fb6d5f73211681a97'
const AGENT_DISTRIBUTION = '6999d949067ed23a02cf7e7b'
const AGENT_SYNTHESIS = '6999d988793564beb34c2378'
const AGENT_SLACK = '6999d978793564beb34c236e'

const AGENTS_INFO = [
  { id: AGENT_QUESTIONNAIRE, name: 'Questionnaire Generator', purpose: 'Generates BPR discovery questionnaires from industry context' },
  { id: AGENT_DISTRIBUTION, name: 'Survey Distribution', purpose: 'Sends surveys to stakeholders via Gmail' },
  { id: AGENT_SYNTHESIS, name: 'Synthesis Coordinator', purpose: 'Analyzes responses and generates discovery briefs' },
  { id: AGENT_SLACK, name: 'Slack Notification', purpose: 'Sends completion notifications to Slack channels' },
]

const INDUSTRIES = [
  'Healthcare', 'Financial Services', 'Manufacturing', 'Retail', 'Technology',
  'Education', 'Government', 'Logistics', 'Energy', 'Telecommunications', 'Other'
]

const COMPANY_SIZES = [
  '1-50 employees', '51-200 employees', '201-500 employees',
  '501-1000 employees', '1001-5000 employees', '5000+ employees'
]

// ==================== TYPES ====================
interface Stakeholder {
  id: string
  name: string
  email: string
  responded: boolean
}

interface Question {
  id: string
  category: string
  question_text: string
  question_type: string
  options: string[]
}

interface ProjectData {
  id: string
  name: string
  client: string
  industry: string
  companySize: string
  scope: string
  status: 'draft' | 'questionnaire_generated' | 'sent' | 'in_progress' | 'synthesis_complete'
  stakeholders: Stakeholder[]
  questions: Question[]
  questionnaireTitle: string
  industryFocus: string
  questionnaireSummary: string
  emailsSent: number
  synthesisResult: SynthesisResult | null
  briefFileUrl: string
  slackNotified: boolean
  slackChannel: string
  createdAt: string
  lastActivity: string
}

interface SynthesisResult {
  status: string
  analysis_summary: string
  key_themes_count: number
  contradictions_count: number
  gaps_count: number
  brief_status: string
  workshop_topics_count: number
  overall_sentiment: string
  message: string
}

// ==================== ERROR BOUNDARY ====================
class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; error: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { hasError: false, error: '' }
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error: error.message }
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
          <div className="text-center p-8 max-w-md">
            <h2 className="text-xl font-semibold mb-2">Something went wrong</h2>
            <p className="text-muted-foreground mb-4 text-sm">{this.state.error}</p>
            <button onClick={() => this.setState({ hasError: false, error: '' })} className="px-4 py-2 bg-primary text-primary-foreground rounded-md text-sm">
              Try again
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// ==================== HELPERS ====================
function generateId(): string {
  return Math.random().toString(36).substring(2, 11)
}

function renderMarkdown(text: string) {
  if (!text) return null
  return (
    <div className="space-y-2">
      {text.split('\n').map((line, i) => {
        if (line.startsWith('### ')) return <h4 key={i} className="font-semibold text-sm mt-3 mb-1">{line.slice(4)}</h4>
        if (line.startsWith('## ')) return <h3 key={i} className="font-semibold text-base mt-3 mb-1">{line.slice(3)}</h3>
        if (line.startsWith('# ')) return <h2 key={i} className="font-bold text-lg mt-4 mb-2">{line.slice(2)}</h2>
        if (line.startsWith('- ') || line.startsWith('* ')) return <li key={i} className="ml-4 list-disc text-sm">{formatInline(line.slice(2))}</li>
        if (/^\d+\.\s/.test(line)) return <li key={i} className="ml-4 list-decimal text-sm">{formatInline(line.replace(/^\d+\.\s/, ''))}</li>
        if (!line.trim()) return <div key={i} className="h-1" />
        return <p key={i} className="text-sm">{formatInline(line)}</p>
      })}
    </div>
  )
}

function formatInline(text: string) {
  const parts = text.split(/\*\*(.*?)\*\*/g)
  if (parts.length === 1) return text
  return parts.map((part, i) => i % 2 === 1 ? <strong key={i} className="font-semibold">{part}</strong> : part)
}

function getStatusColor(status: string): string {
  switch (status) {
    case 'draft': return 'bg-muted text-muted-foreground'
    case 'questionnaire_generated': return 'bg-muted text-muted-foreground'
    case 'sent': return 'bg-blue-900/40 text-blue-300'
    case 'in_progress': return 'bg-yellow-900/40 text-yellow-300'
    case 'synthesis_complete': return 'bg-emerald-900/40 text-emerald-300'
    default: return 'bg-muted text-muted-foreground'
  }
}

function getStatusLabel(status: string): string {
  switch (status) {
    case 'draft': return 'Draft'
    case 'questionnaire_generated': return 'Questionnaire Ready'
    case 'sent': return 'Sent'
    case 'in_progress': return 'In Progress'
    case 'synthesis_complete': return 'Complete'
    default: return status
  }
}

function createEmptyProject(): ProjectData {
  return {
    id: generateId(),
    name: '',
    client: '',
    industry: '',
    companySize: '',
    scope: '',
    status: 'draft',
    stakeholders: [],
    questions: [],
    questionnaireTitle: '',
    industryFocus: '',
    questionnaireSummary: '',
    emailsSent: 0,
    synthesisResult: null,
    briefFileUrl: '',
    slackNotified: false,
    slackChannel: '',
    createdAt: new Date().toISOString(),
    lastActivity: new Date().toISOString(),
  }
}

// ==================== SAMPLE DATA ====================
function createSampleProjects(): ProjectData[] {
  return [
    {
      id: 'sample1',
      name: 'Healthcare Claims BPR',
      client: 'MedCorp Health Systems',
      industry: 'Healthcare',
      companySize: '1001-5000 employees',
      scope: 'End-to-end claims processing workflow including intake, adjudication, payment, and appeals processes.',
      status: 'in_progress',
      stakeholders: [
        { id: 's1', name: 'Dr. Sarah Chen', email: 'sarah.chen@medcorp.com', responded: true },
        { id: 's2', name: 'James Rivera', email: 'j.rivera@medcorp.com', responded: true },
        { id: 's3', name: 'Lisa Park', email: 'l.park@medcorp.com', responded: false },
        { id: 's4', name: 'Tom Bradley', email: 't.bradley@medcorp.com', responded: false },
      ],
      questions: [
        { id: 'q1', category: 'Process Overview', question_text: 'Describe the current end-to-end claims processing workflow from submission to resolution.', question_type: 'open_ended', options: [] },
        { id: 'q2', category: 'Pain Points', question_text: 'What are the top 3 bottlenecks in the current claims process?', question_type: 'open_ended', options: [] },
        { id: 'q3', category: 'Technology', question_text: 'Which systems are currently used for claims management?', question_type: 'multiple_choice', options: ['Epic', 'Cerner', 'Custom Built', 'Other'] },
        { id: 'q4', category: 'Compliance', question_text: 'How do you currently ensure HIPAA compliance in claims data handling?', question_type: 'open_ended', options: [] },
        { id: 'q5', category: 'Metrics', question_text: 'What is the average time from claim submission to first touch?', question_type: 'multiple_choice', options: ['< 24 hours', '1-3 days', '3-7 days', '> 7 days'] },
      ],
      questionnaireTitle: 'Healthcare Claims Process Discovery Survey',
      industryFocus: 'Healthcare',
      questionnaireSummary: 'A comprehensive BPR discovery survey targeting healthcare claims processing workflows, focusing on process bottlenecks, technology gaps, and compliance requirements.',
      emailsSent: 4,
      synthesisResult: null,
      briefFileUrl: '',
      slackNotified: false,
      slackChannel: '#bpr-healthcare',
      createdAt: '2026-02-18T10:00:00Z',
      lastActivity: '2026-02-20T14:30:00Z',
    },
    {
      id: 'sample2',
      name: 'Supply Chain Optimization',
      client: 'GlobalTech Manufacturing',
      industry: 'Manufacturing',
      companySize: '5000+ employees',
      scope: 'Procurement to delivery supply chain including vendor management, inventory, and logistics.',
      status: 'synthesis_complete',
      stakeholders: [
        { id: 's5', name: 'Maria Santos', email: 'm.santos@globaltech.com', responded: true },
        { id: 's6', name: 'Kevin Wu', email: 'k.wu@globaltech.com', responded: true },
        { id: 's7', name: 'Priya Sharma', email: 'p.sharma@globaltech.com', responded: true },
      ],
      questions: [
        { id: 'q6', category: 'Supply Chain', question_text: 'Map your current procurement-to-delivery workflow.', question_type: 'open_ended', options: [] },
        { id: 'q7', category: 'Inventory', question_text: 'How do you currently manage inventory levels across facilities?', question_type: 'open_ended', options: [] },
        { id: 'q8', category: 'Vendor Management', question_text: 'Rate your current vendor evaluation process.', question_type: 'multiple_choice', options: ['Excellent', 'Good', 'Fair', 'Poor'] },
      ],
      questionnaireTitle: 'Supply Chain Process Discovery Survey',
      industryFocus: 'Manufacturing',
      questionnaireSummary: 'Targeted survey for manufacturing supply chain optimization.',
      emailsSent: 3,
      synthesisResult: {
        status: 'completed',
        analysis_summary: '### Key Findings\n\nThe analysis reveals significant opportunities for process improvement across the supply chain. **Vendor management** and **inventory forecasting** emerged as the two most critical areas.\n\n- 78% of respondents cited manual data entry as a major bottleneck\n- Average lead time variance is 4.2 days above target\n- 3 out of 3 respondents flagged visibility gaps between procurement and logistics\n\n### Recommendations\n\n1. Implement real-time inventory tracking across all facilities\n2. Automate vendor performance scoring\n3. Integrate procurement and logistics systems',
        key_themes_count: 5,
        contradictions_count: 1,
        gaps_count: 3,
        brief_status: 'generated',
        workshop_topics_count: 4,
        overall_sentiment: 'Cautiously Optimistic',
        message: 'Synthesis complete. Discovery brief generated successfully.',
      },
      briefFileUrl: '',
      slackNotified: true,
      slackChannel: '#bpr-manufacturing',
      createdAt: '2026-02-10T09:00:00Z',
      lastActivity: '2026-02-19T16:45:00Z',
    },
    {
      id: 'sample3',
      name: 'Digital Banking Onboarding',
      client: 'FirstNational Bank',
      industry: 'Financial Services',
      companySize: '501-1000 employees',
      scope: 'Customer onboarding journey from application to first transaction.',
      status: 'draft',
      stakeholders: [],
      questions: [],
      questionnaireTitle: '',
      industryFocus: '',
      questionnaireSummary: '',
      emailsSent: 0,
      synthesisResult: null,
      briefFileUrl: '',
      slackNotified: false,
      slackChannel: '',
      createdAt: '2026-02-21T08:00:00Z',
      lastActivity: '2026-02-21T08:00:00Z',
    },
  ]
}

// ==================== SIDEBAR COMPONENT ====================
function Sidebar({
  currentScreen,
  onNavigate,
  hasActiveProject,
}: {
  currentScreen: string
  onNavigate: (screen: string) => void
  hasActiveProject: boolean
}) {
  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: <FiGrid className="w-5 h-5" /> },
  ]

  const projectItems = hasActiveProject
    ? [
        { id: 'profile', label: 'Client Profile', icon: <FiUsers className="w-5 h-5" /> },
        { id: 'questionnaire', label: 'Questionnaire', icon: <FiClipboard className="w-5 h-5" /> },
        { id: 'monitoring', label: 'Monitoring', icon: <FiBarChart2 className="w-5 h-5" /> },
      ]
    : []

  return (
    <div className="w-64 bg-card border-r border-border flex flex-col h-screen sticky top-0">
      <div className="p-6">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-accent flex items-center justify-center">
            <FiSearch className="w-5 h-5 text-accent-foreground" />
          </div>
          <div>
            <h1 className="font-bold text-base tracking-tight text-foreground">BPR Discovery</h1>
            <p className="text-xs text-muted-foreground">Agent Platform</p>
          </div>
        </div>
      </div>
      <Separator />
      <ScrollArea className="flex-1 px-3 py-4">
        <div className="space-y-1">
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-200 ${currentScreen === item.id ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:text-foreground hover:bg-secondary'}`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
        {projectItems.length > 0 && (
          <>
            <div className="mt-6 mb-2 px-3">
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Active Project</p>
            </div>
            <div className="space-y-1">
              {projectItems.map((item) => (
                <button
                  key={item.id}
                  onClick={() => onNavigate(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-200 ${currentScreen === item.id ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:text-foreground hover:bg-secondary'}`}
                >
                  {item.icon}
                  {item.label}
                </button>
              ))}
            </div>
          </>
        )}
      </ScrollArea>
      <Separator />
      <div className="p-4">
        <div className="text-xs text-muted-foreground space-y-1.5">
          <p className="font-semibold text-foreground text-xs">Agents</p>
          {AGENTS_INFO.map((a) => (
            <div key={a.id} className="flex items-center gap-2">
              <div className="w-1.5 h-1.5 rounded-full bg-emerald-400 flex-shrink-0" />
              <span className="truncate">{a.name}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

// ==================== STAT CARD COMPONENT ====================
function StatCard({ icon, label, value, accent }: { icon: React.ReactNode; label: string; value: string | number; accent?: boolean }) {
  return (
    <Card className={`shadow-lg ${accent ? 'border-accent/30' : ''}`}>
      <CardContent className="p-5">
        <div className="flex items-center justify-between mb-2">
          <span className="text-muted-foreground">{icon}</span>
          {accent && <div className="w-2 h-2 rounded-full bg-accent animate-pulse" />}
        </div>
        <p className="text-2xl font-bold tracking-tight">{value}</p>
        <p className="text-xs text-muted-foreground mt-1">{label}</p>
      </CardContent>
    </Card>
  )
}

// ==================== LOADING SKELETON COMPONENT ====================
function LoadingSkeleton({ message }: { message: string }) {
  return (
    <Card className="shadow-lg">
      <CardContent className="p-6">
        <div className="flex items-center gap-3 mb-4">
          <FiLoader className="w-5 h-5 text-accent animate-spin" />
          <p className="text-sm font-medium text-accent">{message}</p>
        </div>
        <div className="space-y-3">
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-5/6" />
          <Skeleton className="h-4 w-2/3" />
          <Skeleton className="h-20 w-full" />
        </div>
      </CardContent>
    </Card>
  )
}

// ==================== INLINE STATUS MESSAGE ====================
function StatusMessage({ type, message }: { type: 'success' | 'error' | 'info'; message: string }) {
  if (!message) return null
  const styles = {
    success: 'bg-emerald-900/30 border-emerald-700/40 text-emerald-300',
    error: 'bg-red-900/30 border-red-700/40 text-red-300',
    info: 'bg-blue-900/30 border-blue-700/40 text-blue-300',
  }
  const icons = {
    success: <FiCheckCircle className="w-4 h-4 flex-shrink-0" />,
    error: <FiAlertCircle className="w-4 h-4 flex-shrink-0" />,
    info: <FiClock className="w-4 h-4 flex-shrink-0" />,
  }
  return (
    <div className={`flex items-center gap-2 px-4 py-3 rounded-lg border text-sm ${styles[type]}`}>
      {icons[type]}
      <span>{message}</span>
    </div>
  )
}

// ==================== KNOWLEDGE BASE COMPONENT ====================
function KnowledgeBaseSection() {
  const [docs, setDocs] = useState<RAGDocument[]>([])
  const [loading, setLoading] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error' | 'info'; message: string } | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [fetched, setFetched] = useState(false)

  const fetchDocs = useCallback(async () => {
    setLoading(true)
    const result = await getDocuments(RAG_ID)
    if (result.success && Array.isArray(result.documents)) {
      setDocs(result.documents)
    }
    setLoading(false)
    setFetched(true)
  }, [])

  useEffect(() => {
    if (!fetched) {
      fetchDocs()
    }
  }, [fetched, fetchDocs])

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    setStatusMsg(null)
    const result = await uploadAndTrainDocument(RAG_ID, file)
    if (result.success) {
      setStatusMsg({ type: 'success', message: `"${file.name}" uploaded and training started.` })
      await fetchDocs()
    } else {
      setStatusMsg({ type: 'error', message: result.error ?? 'Upload failed.' })
    }
    setUploading(false)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  return (
    <Card className="shadow-lg">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="text-base">Knowledge Base</CardTitle>
            <CardDescription>Upload BPR templates to improve questionnaire generation</CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={fetchDocs} disabled={loading}>
            <FiRefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {statusMsg && <StatusMessage type={statusMsg.type} message={statusMsg.message} />}
        <div className="border-2 border-dashed border-border rounded-lg p-6 text-center">
          <FiUpload className="w-8 h-8 mx-auto text-muted-foreground mb-2" />
          <p className="text-sm text-muted-foreground mb-3">Upload PDF, DOCX, or TXT files</p>
          <input ref={fileInputRef} type="file" accept=".pdf,.docx,.txt" onChange={handleUpload} className="hidden" />
          <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()} disabled={uploading}>
            {uploading ? <><FiLoader className="w-3.5 h-3.5 mr-1.5 animate-spin" /> Uploading...</> : <><FiUpload className="w-3.5 h-3.5 mr-1.5" /> Choose File</>}
          </Button>
        </div>
        {loading && !fetched ? (
          <div className="space-y-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : docs.length > 0 ? (
          <div className="space-y-2">
            {docs.map((doc, idx) => (
              <div key={doc.id ?? idx} className="flex items-center justify-between p-3 bg-secondary rounded-lg">
                <div className="flex items-center gap-3">
                  <FiFileText className="w-4 h-4 text-accent" />
                  <div>
                    <p className="text-sm font-medium">{doc.fileName}</p>
                    <p className="text-xs text-muted-foreground">{doc.fileType?.toUpperCase()} {doc.status ? `- ${doc.status}` : ''}</p>
                  </div>
                </div>
                <Badge variant="secondary" className="text-xs">{doc.status ?? 'active'}</Badge>
              </div>
            ))}
          </div>
        ) : fetched ? (
          <p className="text-sm text-muted-foreground text-center py-4">No documents uploaded yet.</p>
        ) : null}
      </CardContent>
    </Card>
  )
}

// ==================== DASHBOARD SCREEN ====================
function DashboardScreen({
  projects,
  onNewProject,
  onSelectProject,
  sampleMode,
}: {
  projects: ProjectData[]
  onNewProject: () => void
  onSelectProject: (p: ProjectData) => void
  sampleMode: boolean
}) {
  const activeSurveys = projects.filter((p) => p.status === 'sent' || p.status === 'in_progress').length
  const pendingResponses = projects.reduce((acc, p) => acc + p.stakeholders.filter((s) => !s.responded).length, 0)
  const completedBriefs = projects.filter((p) => p.status === 'synthesis_complete').length

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Dashboard</h2>
          <p className="text-muted-foreground text-sm mt-1">Manage your BPR discovery projects</p>
        </div>
        <Button onClick={onNewProject} className="bg-accent text-accent-foreground hover:bg-accent/90 shadow-lg shadow-accent/20">
          <FiPlus className="w-4 h-4 mr-2" /> New Discovery
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <StatCard icon={<FiSend className="w-5 h-5" />} label="Active Surveys" value={activeSurveys} accent />
        <StatCard icon={<FiClock className="w-5 h-5" />} label="Pending Responses" value={pendingResponses} />
        <StatCard icon={<FiCheckCircle className="w-5 h-5" />} label="Completed Briefs" value={completedBriefs} />
      </div>

      <Card className="shadow-lg">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Projects</CardTitle>
          <CardDescription>Click a project to continue working on it</CardDescription>
        </CardHeader>
        <CardContent>
          {projects.length === 0 ? (
            <div className="text-center py-12">
              <FiFolder className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
              <p className="text-muted-foreground">No projects yet. Create your first BPR discovery.</p>
              <Button variant="outline" className="mt-4" onClick={onNewProject}>
                <FiPlus className="w-4 h-4 mr-2" /> Create Project
              </Button>
            </div>
          ) : (
            <div className="space-y-2">
              {projects.map((p) => {
                const totalStakeholders = p.stakeholders.length
                const respondedCount = p.stakeholders.filter((s) => s.responded).length
                const responseRate = totalStakeholders > 0 ? Math.round((respondedCount / totalStakeholders) * 100) : 0

                return (
                  <button
                    key={p.id}
                    onClick={() => onSelectProject(p)}
                    className="w-full flex items-center justify-between p-4 rounded-lg bg-secondary hover:bg-muted transition-colors text-left group"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-3 mb-1">
                        <p className="font-semibold text-sm truncate">{p.name || 'Untitled Project'}</p>
                        <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${getStatusColor(p.status)}`}>
                          {getStatusLabel(p.status)}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground">{p.client || 'No client'} {p.industry ? `- ${p.industry}` : ''}</p>
                      {totalStakeholders > 0 && (
                        <div className="flex items-center gap-3 mt-2">
                          <Progress value={responseRate} className="h-1.5 flex-1 max-w-[200px]" />
                          <span className="text-xs text-muted-foreground">{responseRate}% response rate</span>
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs text-muted-foreground">{new Date(p.lastActivity).toLocaleDateString()}</span>
                      <FiChevronRight className="w-4 h-4 text-muted-foreground group-hover:text-foreground transition-colors" />
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <KnowledgeBaseSection />
    </div>
  )
}

// ==================== CLIENT PROFILE SCREEN ====================
function ClientProfileScreen({
  project,
  onUpdate,
  onGenerateQuestionnaire,
  activeAgentId,
  agentError,
}: {
  project: ProjectData
  onUpdate: (updates: Partial<ProjectData>) => void
  onGenerateQuestionnaire: () => void
  activeAgentId: string | null
  agentError: string
}) {
  const isGenerating = activeAgentId === AGENT_QUESTIONNAIRE

  const addStakeholder = () => {
    onUpdate({
      stakeholders: [...project.stakeholders, { id: generateId(), name: '', email: '', responded: false }],
    })
  }

  const removeStakeholder = (id: string) => {
    onUpdate({
      stakeholders: project.stakeholders.filter((s) => s.id !== id),
    })
  }

  const updateStakeholder = (id: string, field: 'name' | 'email', value: string) => {
    onUpdate({
      stakeholders: project.stakeholders.map((s) => (s.id === id ? { ...s, [field]: value } : s)),
    })
  }

  const canGenerate = project.name && project.industry && project.scope

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <h2 className="text-2xl font-bold tracking-tight">Client Profile</h2>
        {project.name && <Badge variant="outline">{project.name}</Badge>}
      </div>

      {agentError && <StatusMessage type="error" message={agentError} />}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Left Column: Project Details */}
        <div className="space-y-5">
          <Card className="shadow-lg">
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Project Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <Label htmlFor="projectName">Project Name *</Label>
                <Input id="projectName" placeholder="e.g., Healthcare Claims BPR" value={project.name} onChange={(e) => onUpdate({ name: e.target.value })} className="mt-1.5" />
              </div>
              <div>
                <Label htmlFor="clientName">Client Name</Label>
                <Input id="clientName" placeholder="e.g., MedCorp Health Systems" value={project.client} onChange={(e) => onUpdate({ client: e.target.value })} className="mt-1.5" />
              </div>
              <div>
                <Label>Industry *</Label>
                <Select value={project.industry} onValueChange={(v) => onUpdate({ industry: v })}>
                  <SelectTrigger className="mt-1.5"><SelectValue placeholder="Select industry" /></SelectTrigger>
                  <SelectContent>
                    {INDUSTRIES.map((ind) => <SelectItem key={ind} value={ind}>{ind}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Company Size</Label>
                <Select value={project.companySize} onValueChange={(v) => onUpdate({ companySize: v })}>
                  <SelectTrigger className="mt-1.5"><SelectValue placeholder="Select company size" /></SelectTrigger>
                  <SelectContent>
                    {COMPANY_SIZES.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label htmlFor="scope">BPR Scope *</Label>
                <Textarea id="scope" placeholder="Describe the business processes to be analyzed..." value={project.scope} onChange={(e) => onUpdate({ scope: e.target.value })} className="mt-1.5" rows={4} />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Stakeholders */}
        <div className="space-y-5">
          <Card className="shadow-lg">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-base">Stakeholders</CardTitle>
                  <CardDescription>Add people who will receive the survey</CardDescription>
                </div>
                <Button variant="outline" size="sm" onClick={addStakeholder}>
                  <FiPlus className="w-3.5 h-3.5 mr-1.5" /> Add
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              {project.stakeholders.length === 0 ? (
                <div className="text-center py-8">
                  <FiUsers className="w-10 h-10 text-muted-foreground mx-auto mb-2" />
                  <p className="text-sm text-muted-foreground">No stakeholders added yet.</p>
                  <Button variant="outline" size="sm" className="mt-3" onClick={addStakeholder}>
                    <FiPlus className="w-3.5 h-3.5 mr-1.5" /> Add Stakeholder
                  </Button>
                </div>
              ) : (
                <ScrollArea className="max-h-[400px]">
                  <div className="space-y-3">
                    {project.stakeholders.map((s, idx) => (
                      <div key={s.id} className="flex items-start gap-2 p-3 bg-secondary rounded-lg">
                        <div className="flex-1 space-y-2">
                          <Input placeholder="Full name" value={s.name} onChange={(e) => updateStakeholder(s.id, 'name', e.target.value)} className="h-9 text-sm" />
                          <Input placeholder="Email address" type="email" value={s.email} onChange={(e) => updateStakeholder(s.id, 'email', e.target.value)} className="h-9 text-sm" />
                        </div>
                        <Button variant="ghost" size="sm" onClick={() => removeStakeholder(s.id)} className="text-muted-foreground hover:text-destructive mt-0.5">
                          <FiTrash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    ))}
                  </div>
                </ScrollArea>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {isGenerating ? (
        <LoadingSkeleton message="Generating questionnaire based on your project details..." />
      ) : (
        <Button
          onClick={onGenerateQuestionnaire}
          disabled={!canGenerate}
          className="w-full bg-accent text-accent-foreground hover:bg-accent/90 h-12 text-base shadow-lg shadow-accent/20"
        >
          <FiFileText className="w-5 h-5 mr-2" /> Generate Questionnaire
        </Button>
      )}
    </div>
  )
}

// ==================== QUESTIONNAIRE REVIEW SCREEN ====================
function QuestionnaireScreen({
  project,
  onUpdate,
  onApproveAndSend,
  onBack,
  activeAgentId,
  agentError,
}: {
  project: ProjectData
  onUpdate: (updates: Partial<ProjectData>) => void
  onApproveAndSend: () => void
  onBack: () => void
  activeAgentId: string | null
  agentError: string
}) {
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editText, setEditText] = useState('')
  const [showConfirmDialog, setShowConfirmDialog] = useState(false)
  const isSending = activeAgentId === AGENT_DISTRIBUTION

  const questions = Array.isArray(project.questions) ? project.questions : []

  const startEdit = (q: Question) => {
    setEditingId(q.id)
    setEditText(q.question_text)
  }

  const saveEdit = (id: string) => {
    onUpdate({
      questions: questions.map((q) => (q.id === id ? { ...q, question_text: editText } : q)),
    })
    setEditingId(null)
  }

  const deleteQuestion = (id: string) => {
    onUpdate({ questions: questions.filter((q) => q.id !== id) })
  }

  const addQuestion = () => {
    const newQ: Question = {
      id: generateId(),
      category: 'General',
      question_text: 'New question - click edit to modify',
      question_type: 'open_ended',
      options: [],
    }
    onUpdate({ questions: [...questions, newQ] })
  }

  const moveQuestion = (idx: number, direction: 'up' | 'down') => {
    const newQuestions = [...questions]
    const targetIdx = direction === 'up' ? idx - 1 : idx + 1
    if (targetIdx < 0 || targetIdx >= newQuestions.length) return
    const temp = newQuestions[idx]
    newQuestions[idx] = newQuestions[targetIdx]
    newQuestions[targetIdx] = temp
    onUpdate({ questions: newQuestions })
  }

  const stakeholdersWithEmail = project.stakeholders.filter((s) => s.email)

  if (questions.length === 0 && !isSending) {
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={onBack}><FiArrowLeft className="w-4 h-4 mr-1.5" /> Back</Button>
          <h2 className="text-2xl font-bold tracking-tight">Questionnaire</h2>
        </div>
        <Card className="shadow-lg">
          <CardContent className="text-center py-12">
            <FiClipboard className="w-12 h-12 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground">No questionnaire generated yet. Go to Client Profile to generate one.</p>
            <Button variant="outline" className="mt-4" onClick={onBack}><FiArrowLeft className="w-4 h-4 mr-2" /> Go to Client Profile</Button>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={onBack}><FiArrowLeft className="w-4 h-4 mr-1.5" /> Back</Button>
          <div>
            <h2 className="text-2xl font-bold tracking-tight">{project.questionnaireTitle || 'Questionnaire Review'}</h2>
            {project.industryFocus && <p className="text-sm text-muted-foreground mt-0.5">Industry: {project.industryFocus}</p>}
          </div>
        </div>
        <Badge variant="outline">{questions.length} questions</Badge>
      </div>

      {agentError && <StatusMessage type="error" message={agentError} />}

      {project.questionnaireSummary && (
        <Card className="shadow-lg border-accent/20">
          <CardContent className="p-4">
            <div className="text-sm text-muted-foreground">{renderMarkdown(project.questionnaireSummary)}</div>
          </CardContent>
        </Card>
      )}

      <Card className="shadow-lg">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-base">Questions</CardTitle>
            <Button variant="outline" size="sm" onClick={addQuestion}><FiPlus className="w-3.5 h-3.5 mr-1.5" /> Add Question</Button>
          </div>
        </CardHeader>
        <CardContent>
          <ScrollArea className="max-h-[600px]">
            <div className="space-y-3">
              {questions.map((q, idx) => (
                <div key={q.id} className="p-4 bg-secondary rounded-lg group">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-start gap-3 flex-1 min-w-0">
                      <span className="text-xs font-bold text-muted-foreground mt-1 flex-shrink-0">{idx + 1}</span>
                      <div className="flex-1 min-w-0">
                        {editingId === q.id ? (
                          <div className="flex items-center gap-2">
                            <Textarea value={editText} onChange={(e) => setEditText(e.target.value)} className="text-sm flex-1" rows={2} />
                            <Button variant="ghost" size="sm" onClick={() => saveEdit(q.id)}><FiCheck className="w-4 h-4 text-accent" /></Button>
                            <Button variant="ghost" size="sm" onClick={() => setEditingId(null)}><FiX className="w-4 h-4" /></Button>
                          </div>
                        ) : (
                          <p className="text-sm leading-relaxed">{q.question_text}</p>
                        )}
                        <div className="flex items-center gap-2 mt-2">
                          <Badge variant="secondary" className="text-xs">{q.category}</Badge>
                          <Badge variant="outline" className="text-xs">{q.question_type?.replace('_', ' ')}</Badge>
                        </div>
                        {Array.isArray(q.options) && q.options.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 mt-2">
                            {q.options.map((opt, oi) => (
                              <span key={oi} className="text-xs bg-muted px-2 py-0.5 rounded">{opt}</span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0">
                      <Button variant="ghost" size="sm" onClick={() => moveQuestion(idx, 'up')} disabled={idx === 0}><FiChevronUp className="w-4 h-4" /></Button>
                      <Button variant="ghost" size="sm" onClick={() => moveQuestion(idx, 'down')} disabled={idx === questions.length - 1}><FiChevronDown className="w-4 h-4" /></Button>
                      <Button variant="ghost" size="sm" onClick={() => startEdit(q)}><FiEdit3 className="w-4 h-4" /></Button>
                      <Button variant="ghost" size="sm" onClick={() => deleteQuestion(q.id)} className="hover:text-destructive"><FiTrash2 className="w-4 h-4" /></Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </ScrollArea>
        </CardContent>
      </Card>

      {isSending ? (
        <LoadingSkeleton message="Distributing survey to stakeholders via email..." />
      ) : (
        <div className="flex items-center gap-3">
          <Button
            onClick={() => setShowConfirmDialog(true)}
            disabled={stakeholdersWithEmail.length === 0 || questions.length === 0}
            className="flex-1 bg-accent text-accent-foreground hover:bg-accent/90 h-12 text-base shadow-lg shadow-accent/20"
          >
            <FiSend className="w-5 h-5 mr-2" /> Approve & Send
          </Button>
        </div>
      )}

      {stakeholdersWithEmail.length === 0 && (
        <StatusMessage type="info" message="Add stakeholder email addresses in Client Profile before sending." />
      )}

      {/* Confirm Dialog */}
      <Dialog open={showConfirmDialog} onOpenChange={setShowConfirmDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirm Survey Distribution</DialogTitle>
            <DialogDescription>
              This will email the survey to {stakeholdersWithEmail.length} stakeholder{stakeholdersWithEmail.length !== 1 ? 's' : ''}. Proceed?
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2 py-3">
            {stakeholdersWithEmail.map((s) => (
              <div key={s.id} className="flex items-center gap-2 text-sm">
                <FiMail className="w-4 h-4 text-muted-foreground" />
                <span>{s.name || 'Unnamed'}</span>
                <span className="text-muted-foreground">({s.email})</span>
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowConfirmDialog(false)}>Cancel</Button>
            <Button onClick={() => { setShowConfirmDialog(false); onApproveAndSend() }} className="bg-accent text-accent-foreground hover:bg-accent/90">
              <FiSend className="w-4 h-4 mr-2" /> Send Survey
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

// ==================== MONITORING SCREEN ====================
function MonitoringScreen({
  project,
  onUpdate,
  onRunSynthesis,
  onNotifySlack,
  activeAgentId,
  agentError,
}: {
  project: ProjectData
  onUpdate: (updates: Partial<ProjectData>) => void
  onRunSynthesis: () => void
  onNotifySlack: () => void
  activeAgentId: string | null
  agentError: string
}) {
  const isSynthesizing = activeAgentId === AGENT_SYNTHESIS
  const isNotifying = activeAgentId === AGENT_SLACK

  const totalStakeholders = project.stakeholders.length
  const respondedCount = project.stakeholders.filter((s) => s.responded).length
  const pendingCount = totalStakeholders - respondedCount
  const responseRate = totalStakeholders > 0 ? Math.round((respondedCount / totalStakeholders) * 100) : 0

  const synthesis = project.synthesisResult

  const toggleResponded = (id: string) => {
    onUpdate({
      stakeholders: project.stakeholders.map((s) => (s.id === id ? { ...s, responded: !s.responded } : s)),
    })
  }

  const files = Array.isArray((synthesis as any)?.artifact_files) ? (synthesis as any).artifact_files : []

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <h2 className="text-2xl font-bold tracking-tight">Survey Monitoring</h2>
        {project.name && <Badge variant="outline">{project.name}</Badge>}
      </div>

      {agentError && <StatusMessage type="error" message={agentError} />}

      {/* Response Stats */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <StatCard icon={<FiSend className="w-5 h-5" />} label="Emails Sent" value={project.emailsSent} />
        <StatCard icon={<FiCheckCircle className="w-5 h-5" />} label="Responded" value={respondedCount} accent />
        <StatCard icon={<FiClock className="w-5 h-5" />} label="Pending" value={pendingCount} />
        <Card className="shadow-lg">
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground mb-2">Response Rate</p>
            <p className="text-2xl font-bold tracking-tight mb-2">{responseRate}%</p>
            <Progress value={responseRate} className="h-2" />
          </CardContent>
        </Card>
      </div>

      {/* Stakeholder Table */}
      <Card className="shadow-lg">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Stakeholder Responses</CardTitle>
          <CardDescription>Track survey responses. Click to toggle response status.</CardDescription>
        </CardHeader>
        <CardContent>
          {totalStakeholders === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">No stakeholders to display. Send the survey first.</p>
          ) : (
            <div className="space-y-2">
              {project.stakeholders.map((s) => (
                <div key={s.id} className="flex items-center justify-between p-3 bg-secondary rounded-lg">
                  <div className="flex items-center gap-3">
                    <div className={`w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold ${s.responded ? 'bg-emerald-900/40 text-emerald-300' : 'bg-muted text-muted-foreground'}`}>
                      {(s.name || 'U').charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <p className="text-sm font-medium">{s.name || 'Unnamed'}</p>
                      <p className="text-xs text-muted-foreground">{s.email}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${s.responded ? 'bg-emerald-900/40 text-emerald-300' : 'bg-yellow-900/40 text-yellow-300'}`}>
                      {s.responded ? 'Responded' : 'Pending'}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => toggleResponded(s.id)}
                      title={s.responded ? 'Mark as pending' : 'Mark as responded'}
                    >
                      {s.responded ? <FiX className="w-4 h-4" /> : <FiCheck className="w-4 h-4" />}
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Synthesis Section */}
      <Card className="shadow-lg">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Synthesis & Brief Generation</CardTitle>
          <CardDescription>Analyze survey responses and generate discovery brief</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {isSynthesizing ? (
            <LoadingSkeleton message="Running synthesis: analyzing responses and generating discovery brief..." />
          ) : synthesis ? (
            <div className="space-y-4">
              <StatusMessage type="success" message={synthesis.message || 'Synthesis complete.'} />
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="p-3 bg-secondary rounded-lg text-center">
                  <p className="text-lg font-bold">{synthesis.key_themes_count ?? 0}</p>
                  <p className="text-xs text-muted-foreground">Key Themes</p>
                </div>
                <div className="p-3 bg-secondary rounded-lg text-center">
                  <p className="text-lg font-bold">{synthesis.contradictions_count ?? 0}</p>
                  <p className="text-xs text-muted-foreground">Contradictions</p>
                </div>
                <div className="p-3 bg-secondary rounded-lg text-center">
                  <p className="text-lg font-bold">{synthesis.gaps_count ?? 0}</p>
                  <p className="text-xs text-muted-foreground">Gaps Identified</p>
                </div>
                <div className="p-3 bg-secondary rounded-lg text-center">
                  <p className="text-lg font-bold">{synthesis.workshop_topics_count ?? 0}</p>
                  <p className="text-xs text-muted-foreground">Workshop Topics</p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <Badge variant="outline">Status: {synthesis.status ?? 'N/A'}</Badge>
                <Badge variant="outline">Brief: {synthesis.brief_status ?? 'N/A'}</Badge>
                <Badge variant="secondary">Sentiment: {synthesis.overall_sentiment ?? 'N/A'}</Badge>
              </div>
              {synthesis.analysis_summary && (
                <Card className="bg-muted/50">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm">Analysis Summary</CardTitle>
                  </CardHeader>
                  <CardContent>
                    {renderMarkdown(synthesis.analysis_summary)}
                  </CardContent>
                </Card>
              )}
              {project.briefFileUrl && (
                <a
                  href={project.briefFileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2.5 bg-accent text-accent-foreground rounded-lg text-sm font-medium hover:bg-accent/90 transition-colors shadow-lg shadow-accent/20"
                >
                  <FiDownload className="w-4 h-4" /> Download Discovery Brief (PDF)
                </a>
              )}
            </div>
          ) : (
            <div className="text-center py-6">
              <FiBarChart2 className="w-10 h-10 text-muted-foreground mx-auto mb-3" />
              <p className="text-sm text-muted-foreground mb-4">Run synthesis to analyze survey responses and generate a discovery brief.</p>
              <Button
                onClick={onRunSynthesis}
                disabled={respondedCount === 0}
                className="bg-accent text-accent-foreground hover:bg-accent/90 shadow-lg shadow-accent/20"
              >
                <FiBarChart2 className="w-4 h-4 mr-2" /> Run Synthesis
              </Button>
              {respondedCount === 0 && (
                <p className="text-xs text-muted-foreground mt-2">At least one response is needed before synthesis.</p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Slack Notification Section */}
      {synthesis && (
        <Card className="shadow-lg">
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <FiSlack className="w-5 h-5" /> Slack Notification
            </CardTitle>
            <CardDescription>Notify your team that synthesis is complete</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {project.slackNotified ? (
              <StatusMessage type="success" message={`Team notified in ${project.slackChannel || 'Slack'}.`} />
            ) : isNotifying ? (
              <div className="flex items-center gap-3 p-4 bg-secondary rounded-lg">
                <FiLoader className="w-5 h-5 text-accent animate-spin" />
                <p className="text-sm">Sending Slack notification...</p>
              </div>
            ) : (
              <div className="flex items-center gap-3">
                <Input
                  placeholder="#channel-name"
                  value={project.slackChannel}
                  onChange={(e) => onUpdate({ slackChannel: e.target.value })}
                  className="flex-1"
                />
                <Button
                  onClick={onNotifySlack}
                  disabled={!project.slackChannel}
                  className="bg-accent text-accent-foreground hover:bg-accent/90"
                >
                  <FiSlack className="w-4 h-4 mr-2" /> Notify Team
                </Button>
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  )
}

// ==================== MAIN PAGE COMPONENT ====================
export default function Page() {
  // ---- State ----
  const [currentScreen, setCurrentScreen] = useState<string>('dashboard')
  const [projects, setProjects] = useState<ProjectData[]>([])
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null)
  const [sampleMode, setSampleMode] = useState(false)
  const [activeAgentId, setActiveAgentId] = useState<string | null>(null)
  const [agentError, setAgentError] = useState('')

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null

  // ---- Sample Mode Toggle ----
  useEffect(() => {
    if (sampleMode) {
      setProjects(createSampleProjects())
    } else {
      setProjects([])
      setActiveProjectId(null)
      setCurrentScreen('dashboard')
    }
  }, [sampleMode])

  // ---- Project Management ----
  const createNewProject = useCallback(() => {
    const newProject = createEmptyProject()
    setProjects((prev) => [...prev, newProject])
    setActiveProjectId(newProject.id)
    setCurrentScreen('profile')
  }, [])

  const selectProject = useCallback((p: ProjectData) => {
    setActiveProjectId(p.id)
    if (p.status === 'draft' && p.questions.length === 0) {
      setCurrentScreen('profile')
    } else if (p.status === 'questionnaire_generated' || (p.status === 'draft' && p.questions.length > 0)) {
      setCurrentScreen('questionnaire')
    } else {
      setCurrentScreen('monitoring')
    }
  }, [])

  const updateProject = useCallback((updates: Partial<ProjectData>) => {
    if (!activeProjectId) return
    setProjects((prev) =>
      prev.map((p) =>
        p.id === activeProjectId
          ? { ...p, ...updates, lastActivity: new Date().toISOString() }
          : p
      )
    )
  }, [activeProjectId])

  // ---- Agent Calls ----
  const handleGenerateQuestionnaire = useCallback(async () => {
    if (!activeProject) return
    setAgentError('')
    setActiveAgentId(AGENT_QUESTIONNAIRE)

    const message = `Generate a BPR discovery questionnaire for a ${activeProject.industry} company (${activeProject.companySize || 'unknown size'}). The client is "${activeProject.client || activeProject.name}". BPR Scope: ${activeProject.scope}. Generate relevant questions covering process overview, pain points, technology, stakeholders, and metrics.`

    try {
      const result = await callAIAgent(message, AGENT_QUESTIONNAIRE)
      if (result.success) {
        const data = result?.response?.result
        const questions = Array.isArray(data?.questions) ? data.questions.map((q: any, i: number) => ({
          id: q?.id || generateId(),
          category: q?.category || 'General',
          question_text: q?.question_text || '',
          question_type: q?.question_type || 'open_ended',
          options: Array.isArray(q?.options) ? q.options : [],
        })) : []

        updateProject({
          questions,
          questionnaireTitle: data?.questionnaire_title || 'BPR Discovery Survey',
          industryFocus: data?.industry_focus || activeProject.industry,
          questionnaireSummary: data?.summary || '',
          status: 'questionnaire_generated',
        })
        setCurrentScreen('questionnaire')
      } else {
        setAgentError(result?.error || 'Failed to generate questionnaire. Please try again.')
      }
    } catch (err) {
      setAgentError('Network error generating questionnaire. Please try again.')
    }
    setActiveAgentId(null)
  }, [activeProject, updateProject])

  const handleApproveAndSend = useCallback(async () => {
    if (!activeProject) return
    setAgentError('')
    setActiveAgentId(AGENT_DISTRIBUTION)

    const stakeholderList = activeProject.stakeholders
      .filter((s) => s.email)
      .map((s) => `${s.name || 'Stakeholder'}:${s.email}`)
      .join(', ')

    const formattedQuestions = activeProject.questions
      .map((q, i) => `${i + 1}. [${q.category}] ${q.question_text}${Array.isArray(q.options) && q.options.length > 0 ? ` (Options: ${q.options.join(', ')})` : ''}`)
      .join('\n')

    const message = `Send the following BPR discovery survey to these stakeholders: ${stakeholderList}. Subject: BPR Discovery Survey - ${activeProject.client || activeProject.name}. Email body containing these questions:\n\n${formattedQuestions}`

    try {
      const result = await callAIAgent(message, AGENT_DISTRIBUTION)
      if (result.success) {
        const data = result?.response?.result
        const emailsSent = data?.emails_sent ?? activeProject.stakeholders.filter((s) => s.email).length

        const updatedRecipients = Array.isArray(data?.recipients) ? data.recipients : []
        const updatedStakeholders = activeProject.stakeholders.map((s) => {
          const recipientMatch = updatedRecipients.find((r: any) => r?.email === s.email)
          return {
            ...s,
            responded: false,
          }
        })

        updateProject({
          stakeholders: updatedStakeholders,
          emailsSent,
          status: 'sent',
        })
        setCurrentScreen('monitoring')
      } else {
        setAgentError(result?.error || 'Failed to send survey. Please try again.')
      }
    } catch (err) {
      setAgentError('Network error sending survey. Please try again.')
    }
    setActiveAgentId(null)
  }, [activeProject, updateProject])

  const handleRunSynthesis = useCallback(async () => {
    if (!activeProject) return
    setAgentError('')
    setActiveAgentId(AGENT_SYNTHESIS)

    const respondedNames = activeProject.stakeholders
      .filter((s) => s.responded)
      .map((s) => s.name || s.email)
      .join(', ')

    const message = `Analyze the BPR discovery survey responses for client "${activeProject.client || activeProject.name}" (${activeProject.industry}). ${activeProject.stakeholders.filter((s) => s.responded).length} out of ${activeProject.stakeholders.length} stakeholders have responded: ${respondedNames}. The survey covered: ${activeProject.scope}. Questions covered categories: ${[...new Set(activeProject.questions.map((q) => q.category))].join(', ')}. Please analyze the responses, identify key themes, contradictions, gaps, and generate a comprehensive discovery brief.`

    try {
      const result = await callAIAgent(message, AGENT_SYNTHESIS)
      if (result.success) {
        const data = result?.response?.result
        const synthesisResult: SynthesisResult = {
          status: data?.status || 'completed',
          analysis_summary: data?.analysis_summary || data?.message || '',
          key_themes_count: data?.key_themes_count ?? 0,
          contradictions_count: data?.contradictions_count ?? 0,
          gaps_count: data?.gaps_count ?? 0,
          brief_status: data?.brief_status || 'generated',
          workshop_topics_count: data?.workshop_topics_count ?? 0,
          overall_sentiment: data?.overall_sentiment || 'Neutral',
          message: data?.message || 'Synthesis complete.',
        }

        const artifactFiles = Array.isArray(result?.module_outputs?.artifact_files) ? result.module_outputs.artifact_files : []
        const briefUrl = artifactFiles.length > 0 ? (artifactFiles[0]?.file_url || '') : ''

        updateProject({
          synthesisResult,
          briefFileUrl: briefUrl,
          status: 'synthesis_complete',
        })
      } else {
        setAgentError(result?.error || 'Failed to run synthesis. Please try again.')
      }
    } catch (err) {
      setAgentError('Network error running synthesis. Please try again.')
    }
    setActiveAgentId(null)
  }, [activeProject, updateProject])

  const handleNotifySlack = useCallback(async () => {
    if (!activeProject || !activeProject.slackChannel) return
    setAgentError('')
    setActiveAgentId(AGENT_SLACK)

    const synthesis = activeProject.synthesisResult
    const statsLine = synthesis
      ? `Key themes: ${synthesis.key_themes_count}, Contradictions: ${synthesis.contradictions_count}, Gaps: ${synthesis.gaps_count}, Workshop topics: ${synthesis.workshop_topics_count}, Sentiment: ${synthesis.overall_sentiment}`
      : 'Synthesis data unavailable'

    const message = `Send a notification to Slack channel ${activeProject.slackChannel} that synthesis is complete for client ${activeProject.client || activeProject.name}. Include: ${statsLine}. Discovery brief has been generated.`

    try {
      const result = await callAIAgent(message, AGENT_SLACK)
      if (result.success) {
        updateProject({ slackNotified: true })
      } else {
        setAgentError(result?.error || 'Failed to send Slack notification. Please try again.')
      }
    } catch (err) {
      setAgentError('Network error sending Slack notification. Please try again.')
    }
    setActiveAgentId(null)
  }, [activeProject, updateProject])

  // ---- Render ----
  const renderScreen = () => {
    switch (currentScreen) {
      case 'profile':
        return activeProject ? (
          <ClientProfileScreen
            project={activeProject}
            onUpdate={updateProject}
            onGenerateQuestionnaire={handleGenerateQuestionnaire}
            activeAgentId={activeAgentId}
            agentError={agentError}
          />
        ) : null
      case 'questionnaire':
        return activeProject ? (
          <QuestionnaireScreen
            project={activeProject}
            onUpdate={updateProject}
            onApproveAndSend={handleApproveAndSend}
            onBack={() => setCurrentScreen('profile')}
            activeAgentId={activeAgentId}
            agentError={agentError}
          />
        ) : null
      case 'monitoring':
        return activeProject ? (
          <MonitoringScreen
            project={activeProject}
            onUpdate={updateProject}
            onRunSynthesis={handleRunSynthesis}
            onNotifySlack={handleNotifySlack}
            activeAgentId={activeAgentId}
            agentError={agentError}
          />
        ) : null
      default:
        return (
          <DashboardScreen
            projects={projects}
            onNewProject={createNewProject}
            onSelectProject={selectProject}
            sampleMode={sampleMode}
          />
        )
    }
  }

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-background text-foreground flex">
        {/* Sidebar */}
        <Sidebar
          currentScreen={currentScreen}
          onNavigate={(screen) => {
            setAgentError('')
            setCurrentScreen(screen)
          }}
          hasActiveProject={activeProject !== null}
        />

        {/* Main Content */}
        <div className="flex-1 flex flex-col min-h-screen">
          {/* Top Bar */}
          <header className="sticky top-0 z-30 bg-card/80 backdrop-blur-lg border-b border-border px-6 py-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                {currentScreen !== 'dashboard' && activeProject && (
                  <Button variant="ghost" size="sm" onClick={() => { setActiveProjectId(null); setCurrentScreen('dashboard'); setAgentError('') }}>
                    <FiArrowLeft className="w-4 h-4 mr-1.5" /> All Projects
                  </Button>
                )}
                {activeAgentId && (
                  <div className="flex items-center gap-2 px-3 py-1 bg-accent/10 rounded-full">
                    <div className="w-2 h-2 rounded-full bg-accent animate-pulse" />
                    <span className="text-xs text-accent font-medium">
                      {AGENTS_INFO.find((a) => a.id === activeAgentId)?.name || 'Agent'} processing...
                    </span>
                  </div>
                )}
              </div>
              <div className="flex items-center gap-3">
                <Label htmlFor="sampleToggle" className="text-xs text-muted-foreground cursor-pointer">Sample Data</Label>
                <Switch
                  id="sampleToggle"
                  checked={sampleMode}
                  onCheckedChange={setSampleMode}
                />
              </div>
            </div>
          </header>

          {/* Page Content */}
          <main className="flex-1 p-6 overflow-y-auto">
            <div className="max-w-5xl mx-auto">
              {renderScreen()}
            </div>
          </main>
        </div>
      </div>
    </ErrorBoundary>
  )
}

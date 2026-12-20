import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import { ThemeProvider } from './contexts/ThemeContext'
import { LanguageProvider } from './contexts/LanguageContext'
import { AuthProvider } from './contexts/AuthContext'
import { IdentityProvider } from './contexts/IdentityContext'
import { MotionConfig } from 'motion/react'
import FeedbackHost from './components/ui/FeedbackHost'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {/* reducedMotion="user": semua animasi motion/react menghormati setelan
        "kurangi gerakan" OS (transform dimatikan, opacity tetap). */}
    <MotionConfig reducedMotion="user">
    <ThemeProvider>
      <LanguageProvider>
        <AuthProvider>
          <IdentityProvider>
            <App />
          </IdentityProvider>
        </AuthProvider>
      </LanguageProvider>
      {/* Toast + dialog konfirmasi global (pengganti alert/confirm). */}
      <FeedbackHost />
    </ThemeProvider>
    </MotionConfig>
  </StrictMode>,
)

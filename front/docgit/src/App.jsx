import { Navigate, Route, Routes } from 'react-router-dom'
import { RequireAuth } from './auth.jsx'
import Header from './components/Header.jsx'
import ProjectLayout from './components/ProjectLayout.jsx'
import Landing from './pages/Landing.jsx'
import { FindPassword, Login, ResetPassword, Signup } from './pages/Auth.jsx'
import Guide from './pages/Guide.jsx'
import Projects from './pages/Projects.jsx'
import NewProject from './pages/NewProject.jsx'
import Versions from './pages/Versions.jsx'
import VersionDetail from './pages/VersionDetail.jsx'
import UploadVersion from './pages/UploadVersion.jsx'
import Compare from './pages/Compare.jsx'
import Merge from './pages/Merge.jsx'
import Feedback from './pages/Feedback.jsx'
import Check from './pages/Check.jsx'
import Files from './pages/Files.jsx'
import Settings from './pages/Settings.jsx'
import Join from './pages/Join.jsx'
import NotFound from './pages/NotFound.jsx'

const shared = (
  <>
    <Route index element={<Navigate to="versions" replace />} />
    <Route path="versions" element={<Versions />} />
    <Route path="versions/:vid" element={<VersionDetail />} />
    <Route path="compare" element={<Compare />} />
    <Route path="merge" element={<Merge />} />
    <Route path="feedback" element={<Feedback />} />
    <Route path="check" element={<Check />} />
    <Route path="files" element={<Files />} />
    <Route path="settings" element={<Settings />} />
  </>
)

export default function App() {
  return (
    <>
      <Header />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="/find-password" element={<FindPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route element={<RequireAuth />}>
        <Route path="/guide" element={<Guide />} />
        <Route path="/projects" element={<Projects />} />
        <Route path="/projects/new" element={<NewProject />} />
        <Route path="/join/:token" element={<Join />} />
        <Route path="/projects/:pid" element={<ProjectLayout />}>
          <Route path="versions/new" element={<UploadVersion />} />
          {shared}
        </Route>
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  )
}

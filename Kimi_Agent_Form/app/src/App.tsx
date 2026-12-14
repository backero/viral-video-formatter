import { Routes, Route } from 'react-router'
import Home from './pages/Home'
import Phase0 from './pages/Phase0'
import Phase1 from './pages/Phase1'
import Phase2 from './pages/Phase2'
import Phase3 from './pages/Phase3'
import Phase4 from './pages/Phase4'
import Phase5 from './pages/Phase5'
import Phase6 from './pages/Phase6'
import Phase7 from './pages/Phase7'
import Share from './pages/Share'
import { FormDataProvider } from './context/FormDataContext'

export default function App() {
  return (
    <FormDataProvider>
      <Routes>
        {/* Core Pages */}
        <Route path="/" element={<Home />} />
        <Route path="/phase/0" element={<Phase0 />} />
        <Route path="/phase/1" element={<Phase1 />} />
        <Route path="/phase/2" element={<Phase2 />} />
        <Route path="/phase/3" element={<Phase3 />} />
        <Route path="/phase/4" element={<Phase4 />} />
        <Route path="/phase/5" element={<Phase5 />} />
        <Route path="/phase/6" element={<Phase6 />} />
        <Route path="/phase/7" element={<Phase7 />} />
        <Route path="/share/:contentId" element={<Share />} />
      </Routes>
    </FormDataProvider>
  )
}

import { Route, Routes } from 'react-router-dom';
import LandingPage from './pages/LandingPage';

export function App() {
  return (
    <Routes>
      <Route path="/" element={<LandingPage />} />
    </Routes>
  );
}

export default App;

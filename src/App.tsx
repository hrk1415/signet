import { Route, Routes } from "react-router-dom";
import { Layout } from "./components/Layout";
import { HomePage } from "./pages/HomePage";
import { MintPage } from "./pages/MintPage";
import { PassportPage } from "./pages/PassportPage";
import { CredentialPage } from "./pages/CredentialPage";
import { VerifyPage } from "./pages/VerifyPage";
import { SharePage } from "./pages/SharePage";
import { LabPage } from "./pages/LabPage";
import { SetupPage } from "./pages/SetupPage";
import { NotFoundPage } from "./pages/NotFoundPage";

export function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="mint" element={<MintPage />} />
        <Route path="mint/:slug" element={<MintPage />} />
        <Route path="passport" element={<PassportPage />} />
        <Route path="credential/:id" element={<CredentialPage />} />
        <Route path="verify" element={<VerifyPage />} />
        <Route path="p/:token" element={<SharePage />} />
        <Route path="lab" element={<LabPage />} />
        <Route path="setup" element={<SetupPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}

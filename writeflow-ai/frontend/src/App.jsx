import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { BlogProvider } from './context/BlogContext';
import AppLayout from './layouts/AppLayout';

import CreateBlog from './pages/CreateBlog';
import BlogEditor from './pages/BlogEditor';
import Templates from './pages/Templates';
import Settings from './pages/Settings';

function App() {
  return (
    <AuthProvider>
      <BlogProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<AppLayout />}>
              <Route index element={<CreateBlog />} />
              <Route path="editor" element={<BlogEditor />} />
              <Route path="editor/:id" element={<BlogEditor />} />
              <Route path="templates" element={<Templates />} />
              <Route path="settings" element={<Settings />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </BlogProvider>
    </AuthProvider>
  );
}

export default App;

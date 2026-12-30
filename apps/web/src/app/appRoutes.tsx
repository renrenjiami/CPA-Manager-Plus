import type { RouteObject } from 'react-router-dom';
import { Suspense, lazy } from 'react';
import { LoadingSpinner } from '@/components/ui/LoadingSpinner';
import { LoginPage } from '@/pages/LoginPage';
import { ProtectedRoute } from '@/router/ProtectedRoute';
import { RootShell } from './RootShell';

const MainLayout = lazy(async () => ({ default: (await import('@/components/layout/MainLayout')).MainLayout }));

const appRoutes: RouteObject[] = [
  {
    element: <RootShell />,
    children: [
      { path: '/login', element: <LoginPage /> },
      {
        path: '/*',
        element: (
          <ProtectedRoute>
            <Suspense fallback={<LoadingSpinner size={28} />}><MainLayout /></Suspense>
          </ProtectedRoute>
        ),
      },
    ],
  },
];

export const createAppRoutes = (): RouteObject[] => appRoutes;

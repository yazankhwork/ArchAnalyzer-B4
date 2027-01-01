import { useOutletContext } from 'react-router';
import type { Project } from '../../services/types.ts';

/** The open project. Works in every screen that is registered in app/project-screens.tsx. */
export const useProject = () => useOutletContext<Project>();

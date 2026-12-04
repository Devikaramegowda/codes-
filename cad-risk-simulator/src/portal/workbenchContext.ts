/**
 * Shared settings between the portal and the original simulator ("Clinical
 * Workbench") when the simulator is opened from inside the portal.
 *
 *  • allowedNav – which simulator pages are shown in its sidebar (patients get a
 *                 simpler set; doctors/admins get everything).
 *  • hideScenarioBar – patients should not switch simulated scenarios.
 *  • onReportExtracted – when a report is uploaded inside the simulator for a
 *                 real patient, it is also saved to that patient's record.
 */
import { create } from 'zustand';

export interface WorkbenchContext {
  active: boolean;
  allowedNav: string[] | null;
  hideScenarioBar: boolean;
  set: (patch: Partial<Omit<WorkbenchContext, 'set'>>) => void;
}

export const useWorkbenchContext = create<WorkbenchContext>((set) => ({
  active: false,
  allowedNav: null,
  hideScenarioBar: false,
  set: (patch) => set(patch),
}));

export const isNavAllowed = (id: string) => {
  const nav = useWorkbenchContext.getState().allowedNav;
  return !nav || nav.includes(id);
};

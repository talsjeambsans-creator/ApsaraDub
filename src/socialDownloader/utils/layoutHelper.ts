export type LayoutWidthMode = 'fullscreen' | 'centered';

export interface LayoutContainerClasses {
  headerInner: string;
  mainContainer: string;
  footerInner: string;
  heroSection: string;
  historyGrid: string;
  douyinGrid: string;
  videoPreviewCol: string;
  videoActionsCol: string;
}

export function getLayoutContainerClasses(mode: LayoutWidthMode = 'fullscreen'): LayoutContainerClasses {
  if (mode === 'centered') {
    return {
      headerInner: 'max-w-6xl mx-auto px-4 sm:px-6 h-18 flex items-center justify-between gap-3',
      mainContainer: 'flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 md:py-10 flex flex-col gap-7',
      footerInner: 'max-w-6xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-3',
      heroSection: 'text-center max-w-2xl mx-auto flex flex-col items-center gap-3',
      historyGrid: 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3',
      douyinGrid: 'grid grid-cols-1 md:grid-cols-2 gap-3.5',
      videoPreviewCol: 'md:col-span-5 flex flex-col gap-2',
      videoActionsCol: 'md:col-span-7 flex flex-col gap-4 w-full min-w-0'
    };
  }

  return {
    headerInner: 'w-full px-4 sm:px-6 lg:px-8 h-16 sm:h-18 flex items-center justify-between gap-3',
    mainContainer: 'flex-1 w-full px-4 sm:px-6 lg:px-8 py-5 md:py-7 flex flex-col gap-6',
    footerInner: 'w-full px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-3',
    heroSection: 'text-center w-full max-w-4xl mx-auto flex flex-col items-center gap-2.5',
    historyGrid: 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3',
    douyinGrid: 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5',
    videoPreviewCol: 'md:col-span-5 lg:col-span-4 flex flex-col gap-2',
    videoActionsCol: 'md:col-span-7 lg:col-span-8 flex flex-col gap-4 w-full min-w-0'
  };
}

export function resolveNextLayoutMode(current: LayoutWidthMode): LayoutWidthMode {
  return current === 'fullscreen' ? 'centered' : 'fullscreen';
}

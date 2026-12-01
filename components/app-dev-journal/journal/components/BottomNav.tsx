// @ts-nocheck
import React, { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { Calendar, Lightbulb, Star, Settings, Home, EyeOff, ClipboardList, Layers } from 'lucide-react';

interface BottomNavProps {
  onNavChange: (nav: string) => void;
  currentView: string;
}

export default function BottomNav({ onNavChange, currentView }: BottomNavProps) {
  const [isTrackerOpen, setIsTrackerOpen] = useState(false);

  useEffect(() => {
    const handleTrackerState = (e: any) => {
      setIsTrackerOpen(Boolean(e?.detail?.isOpen));
    };
    const handleTrackerOpen = () => setIsTrackerOpen(true);
    const handleTrackerClose = () => setIsTrackerOpen(false);

    window.addEventListener('slh_tracker_state_changed', handleTrackerState);
    window.addEventListener('slh_open_ag_tracker', handleTrackerOpen);
    window.addEventListener('slh_close_ag_tracker', handleTrackerClose);

    return () => {
      window.removeEventListener('slh_tracker_state_changed', handleTrackerState);
      window.removeEventListener('slh_open_ag_tracker', handleTrackerOpen);
      window.removeEventListener('slh_close_ag_tracker', handleTrackerClose);
    };
  }, []);

  const handleAgTrackerClick = () => {
    if (isTrackerOpen) return;
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('slh_open_ag_tracker'));
    }
  };

  const handleViewClick = (view: string) => {
    if (isTrackerOpen && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('slh_close_ag_tracker'));
    }
    onNavChange(view);
  };

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-50 bg-journal-cover text-primary-foreground border-t border-border journal-bottom-nav">
      <div className="max-w-6xl mx-auto grid grid-cols-8 items-center">
        {/* 1. Home */}
        <Button
          variant="ghost"
          aria-current={!isTrackerOpen && currentView === 'projects' ? 'page' : undefined}
          onClick={() => handleViewClick('projects')}
          className="flex flex-col items-center h-auto py-1 text-muted-foreground hover:bg-journal-cover hover:text-journal-label focus-visible:bg-journal-cover px-0.5 min-w-0"
          title="Home"
          aria-label="Home"
        >
          <Home size={18} />
          <span className="text-[10px] sm:text-xs leading-tight mt-0.5 truncate max-w-full">Home</span>
        </Button>

        {/* 2. AG Account Tracker */}
        <Button
          variant="ghost"
          aria-current={isTrackerOpen ? 'page' : undefined}
          onClick={handleAgTrackerClick}
          className="flex flex-col items-center h-auto py-1 text-muted-foreground hover:bg-journal-cover hover:text-journal-label focus-visible:bg-journal-cover px-0.5 min-w-0"
          title="AG Account Tracker"
          aria-label="AG Account Tracker"
        >
          <ClipboardList size={18} />
          <span className="text-[10px] sm:text-xs leading-tight mt-0.5 truncate max-w-full">
            <span className="sm:hidden">AG</span>
            <span className="hidden sm:inline">AG Tracker</span>
          </span>
        </Button>

        {/* 3. Favorites */}
        <Button
          variant="ghost"
          aria-current={!isTrackerOpen && currentView === 'favorites' ? 'page' : undefined}
          onClick={() => handleViewClick('favorites')}
          className="flex flex-col items-center h-auto py-1 text-muted-foreground hover:bg-journal-cover hover:text-journal-label focus-visible:bg-journal-cover px-0.5 min-w-0"
          title="Favorites"
          aria-label="Favorites"
        >
          <Star size={18} />
          <span className="text-[10px] sm:text-xs leading-tight mt-0.5 truncate max-w-full">
            <span className="sm:hidden">Favs</span>
            <span className="hidden sm:inline">Favorites</span>
          </span>
        </Button>

        {/* 4. SLH Apps */}
        <Button
          variant="ghost"
          aria-current={!isTrackerOpen && currentView === 'slh' ? 'page' : undefined}
          onClick={() => handleViewClick('slh')}
          className="flex flex-col items-center h-auto py-1 text-muted-foreground hover:bg-journal-cover hover:text-journal-label focus-visible:bg-journal-cover px-0.5 min-w-0"
          title="SLH Apps"
          aria-label="SLH Apps"
        >
          <Layers size={18} />
          <span className="text-[10px] sm:text-xs leading-tight mt-0.5 truncate max-w-full">
            <span className="sm:hidden">SLH</span>
            <span className="hidden sm:inline">SLH Apps</span>
          </span>
        </Button>

        {/* 5. Hidden */}
        <Button
          variant="ghost"
          aria-current={!isTrackerOpen && currentView === 'hidden' ? 'page' : undefined}
          onClick={() => handleViewClick('hidden')}
          className="flex flex-col items-center h-auto py-1 text-muted-foreground hover:bg-journal-cover hover:text-journal-label focus-visible:bg-journal-cover px-0.5 min-w-0"
          title="Hidden"
          aria-label="Hidden"
        >
          <EyeOff size={18} />
          <span className="text-[10px] sm:text-xs leading-tight mt-0.5 truncate max-w-full">Hidden</span>
        </Button>

        {/* 6. To-Do */}
        <Button
          variant="ghost"
          aria-current={!isTrackerOpen && currentView === 'todo' ? 'page' : undefined}
          onClick={() => handleViewClick('todo')}
          className="flex flex-col items-center h-auto py-1 text-muted-foreground hover:bg-journal-cover hover:text-journal-label focus-visible:bg-journal-cover px-0.5 min-w-0"
          title="To-Do"
          aria-label="To-Do"
        >
          <Calendar size={18} />
          <span className="text-[10px] sm:text-xs leading-tight mt-0.5 truncate max-w-full">To-Do</span>
        </Button>

        {/* 7. Ideas */}
        <Button
          variant="ghost"
          aria-current={!isTrackerOpen && currentView === 'ideas' ? 'page' : undefined}
          onClick={() => handleViewClick('ideas')}
          className="flex flex-col items-center h-auto py-1 text-muted-foreground hover:bg-journal-cover hover:text-journal-label focus-visible:bg-journal-cover px-0.5 min-w-0"
          title="Ideas"
          aria-label="Ideas"
        >
          <Lightbulb size={18} />
          <span className="text-[10px] sm:text-xs leading-tight mt-0.5 truncate max-w-full">Ideas</span>
        </Button>

        {/* 8. Settings */}
        <Button
          variant="ghost"
          aria-current={!isTrackerOpen && currentView === 'settings' ? 'page' : undefined}
          onClick={() => handleViewClick('settings')}
          className="flex flex-col items-center h-auto py-1 text-muted-foreground hover:bg-journal-cover hover:text-journal-label focus-visible:bg-journal-cover px-0.5 min-w-0"
          title="Settings"
          aria-label="Settings"
        >
          <Settings size={18} />
          <span className="text-[10px] sm:text-xs leading-tight mt-0.5 truncate max-w-full">Settings</span>
        </Button>
      </div>
    </nav>
  );
}

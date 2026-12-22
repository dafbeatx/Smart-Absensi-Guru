import React from 'react';
import {
  BarChart3,
  BookOpen,
  Building2,
  FileText,
  Scale,
  Target,
  Users,
} from 'lucide-react';
import type { MeetingType } from '../../../types/meeting-minutes.types';

export const MeetingTypeIcon: React.FC<{ type: MeetingType; className?: string }> = ({
  type,
  className = 'w-3.5 h-3.5 shrink-0',
}) => {
  switch (type) {
    case 'DEWAN_GURU':
      return <Users className={className} />;
    case 'KURIKULUM':
      return <BookOpen className={className} />;
    case 'KESISWAAN':
      return <Target className={className} />;
    case 'KOMITE':
      return <Building2 className={className} />;
    case 'EVALUASI':
      return <BarChart3 className={className} />;
    case 'KEDISIPLINAN':
      return <Scale className={className} />;
    default:
      return <FileText className={className} />;
  }
};

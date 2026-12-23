
export enum Screen {
  Home = 'HomeScreen',
  SocialDecoder = 'SocialDecoderScreen',
  PracticeRoom = 'PracticeRoomScreen',
  CalmZone = 'CalmZoneScreen'
}

export type AgeGroup = '10-12' | '12+';
export type Language = 'en' | 'mk';

export interface ActiveTasks {
  // Add other persistent tasks here if needed in the future
}

export type StreakTaskKey = 'why' | 'practice' | 'calm';

export interface StreakState {
  count: number;
  lastCompletedDate: string | null;
  taskDate: string | null;
  todayTasks: {
    why: boolean;
    practice: boolean;
    calm: boolean;
  };
}

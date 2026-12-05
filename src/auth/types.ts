export type Role = 'participant' | 'organizer';

export interface User {
  id: number;
  name: string;
  email: string;
  role: Role;
}

export const YEARS = ['1st Year', '2nd Year', '3rd Year', '4th Year'];

export const DEPARTMENTS = [
  { code: 'CSE', name: 'Computer Science and Engineering', label: 'Computer Science and Engineering (CSE)' },
  { code: 'IT', name: 'Information Technology', label: 'Information Technology (IT)' },
  { code: 'AIDS', name: 'Artificial Intelligence and Data Science', label: 'Artificial Intelligence and Data Science (AI & DS)' },
  { code: 'AIML', name: 'Artificial Intelligence and Machine Learning', label: 'Artificial Intelligence and Machine Learning (AI & ML)' },
  { code: 'ECE', name: 'Electronics and Communication Engineering', label: 'Electronics and Communication Engineering (ECE)' },
  { code: 'EEE', name: 'Electrical and Electronics Engineering', label: 'Electrical and Electronics Engineering (EEE)' },
  { code: 'MECH', name: 'Mechanical Engineering', label: 'Mechanical Engineering (MECH)' },
  { code: 'CIVIL', name: 'Civil Engineering', label: 'Civil Engineering' },
  { code: 'CSBS', name: 'Computer Science and Business Systems', label: 'Computer Science and Business Systems (CSBS)' },
  { code: 'CYBER', name: 'Cyber Security', label: 'Cyber Security' },
  { code: 'CSD', name: 'Computer Science and Design', label: 'Computer Science and Design (CSD)' },
  { code: 'BIOTECH', name: 'Biotechnology', label: 'Biotechnology' },
  { code: 'CHEM', name: 'Chemical Engineering', label: 'Chemical Engineering' },
  { code: 'AUTO', name: 'Automobile Engineering', label: 'Automobile Engineering' },
];

export function formatDepartmentLabel(code, name) {
  const known = DEPARTMENTS.find((d) => d.code.toUpperCase() === String(code || '').toUpperCase());
  if (known) return known.label;
  if (name && code) return `${name} (${code})`;
  return name || code || '';
}

import { createContext, useContext } from 'react'

/**
 * Where the entry being shown lives: "library" for a Library entry, otherwise undefined (the open adventure).
 * Art uploaded for a Library entry is stored with the Library, so it shows in every adventure.
 */
export const RecordHomeContext = createContext<string | undefined>(undefined)
export const useRecordHome = () => useContext(RecordHomeContext)

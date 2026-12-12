import * as z from 'zod'
import {
  createDocument,
  deleteDocument,
  downloadDocument,
  getDocument,
  listDocuments,
  retryDocument,
  updateDocument,
  uploadDocument,
} from './documents'
import {
  createSection,
  deleteSection,
  getSection,
  sectionTree,
  updateSection,
} from './sections'
import { attemptRoutes } from './attempts'
import { categoryRoutes, subjectRoutes } from './catalog'
import { courseRoutes } from './courses'
import { lessonRoutes, moduleRoutes, sourceRoutes } from './lessons'
import { listRoutes } from './lists'
import { meRoutes } from './me'
import { testRoutes } from './tests'
import { addTodo, listTodos } from './todos'

// validation messages in Macedonian
z.config(z.locales.mk())

export default {
  listTodos,
  addTodo,
  subjects: subjectRoutes,
  categories: categoryRoutes,
  courses: courseRoutes,
  modules: moduleRoutes,
  lessons: lessonRoutes,
  sources: sourceRoutes,
  lists: listRoutes,
  tests: testRoutes,
  attempts: attemptRoutes,
  me: meRoutes,
  documents: {
    upload: uploadDocument,
    create: createDocument,
    list: listDocuments,
    get: getDocument,
    update: updateDocument,
    delete: deleteDocument,
    retry: retryDocument,
    download: downloadDocument,
  },
  sections: {
    tree: sectionTree,
    get: getSection,
    create: createSection,
    update: updateSection,
    delete: deleteSection,
  },
}

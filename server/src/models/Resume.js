import { z } from 'zod'
import mongoose from 'mongoose'

export const choices = {
  location: ['Remote', 'India', 'Bangalore, India', 'Hyderabad, India', 'Pune, India', 'Mumbai, India', 'Delhi, India', 'Chennai, India', 'New York, USA', 'London, UK', 'San Francisco, USA'],
  employmentType: ['Any', 'Full-time', 'Internship', 'Part-time', 'Contract'],
  experience: ['Entry level', 'Mid level', 'Senior level', 'Lead / Principal'],
  workMode: ['Remote', 'Hybrid', 'On-site', 'Flexible'],
}

const selection = options => z.union([
  z.enum(options), z.array(z.enum(options)).min(1).max(options.length),
]).transform(value => [...new Set([value].flat())])

export const jobSelections = z.object({
  location: selection(choices.location),
  workMode: selection(choices.workMode),
}).transform(({ location, workMode }) => ({
  locations: location, workModes: workMode,
})).refine(({ locations, workModes }) =>
  !locations.includes('Remote') || workModes.includes('Remote') || workModes.includes('Flexible'),
  'Remote location requires Remote or Flexible work mode.')

const schema = new mongoose.Schema({
  userId:{type:String,index:true,immutable:true},
  roles: { type: [String], required: true },
  location: { type: String, required: true, enum: choices.location },
  employmentType: { type: String, enum: choices.employmentType, default: 'Any' },
  experience: { type: String, required: true, enum: choices.experience },
  workMode: { type: String, required: true, enum: choices.workMode },
  locations: { type: [String], default: undefined },
  workModes: { type: [String], default: undefined },
  portfolio: { type: String, required: true },
  github: String,
  analysis: { type: String, ref: 'ResumeAnalysis', required: true, select: false },
  text: { type: String, required: true, select: false },
  file: {
    name: { type: String, required: true },
    mimeType: { type: String, required: true },
    size: { type: Number, required: true },
    data: { type: Buffer, required: true, select: false },
  },
}, { timestamps: true, bufferCommands: false })

export default mongoose.model('Resume', schema)

"use client"

import { useState, useEffect, useRef } from "react"
import { Image, X, HelpCircle } from "lucide-react"
import { PasswordInput } from "@/components/ui/password-input"
import CustomFieldsSection, { CustomField } from "./custom-fields-section"

export default function EditPasswordModal({ onClose, onSave, passwordData, folders, theme, onOpenHelp }: { onClose: () => void, onSave: (data: any) => void, passwordData: any, folders: any[], theme: string, onOpenHelp?: (id?: string) => void }) {
  const [formData, setFormData] = useState({
    title: "",
    website: "",
    username: "",
    password: "",
    notes: "",
    category: "General",
    folder_id: "",
    picture: "",
    customFields: [] as CustomField[]
  })
  const [previewImage, setPreviewImage] = useState<string | null>(null)
  const [showPassword, setShowPassword] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Categories list
  const categories = [
    "General",
    "Work",
    "Personal",
    "Finance",
    "Social",
    "Servers",
    "Health Insurance",
    "Memberships",
    "Secure Notes",
    "Passports",
    "Identity Cards",
    "Software Licenses",
    "SSH Keys",
  ]

  // Initialize form with existing data
  useEffect(() => {
    if (passwordData) {
      setFormData({
        title: passwordData.title || "",
        website: passwordData.website || "",
        username: passwordData.username || "",
        password: passwordData.password || "",
        notes: passwordData.notes || "",
        category: passwordData.category || "General",
        folder_id: passwordData.folder_id || "",
        picture: passwordData.picture || "",
        customFields: passwordData.item_metadata?.customFields || []
      })

      if (passwordData.picture || passwordData.item_metadata?.picture) {
        setPreviewImage(passwordData.picture || passwordData.item_metadata?.picture)
      }
    }
  }, [passwordData])

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target
    setFormData({
      ...formData,
      [name]: value,
    })
  }

  const handleCustomFieldsChange = (fields: CustomField[]) => {
    setFormData({
      ...formData,
      customFields: fields
    })
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      const reader = new FileReader()
      reader.onloadend = () => {
        const base64String = reader.result
        if (typeof base64String === 'string') {
          setFormData({
            ...formData,
            picture: base64String,
          })
          setPreviewImage(base64String)
        }
        console.log("Picture uploaded")
      }
      reader.readAsDataURL(file)
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    try {
      // Find selected folder to get its path for compatibility
      const selectedFolder = folders.find(f => f.id === formData.folder_id)
      const folderPath = selectedFolder ? selectedFolder.path : ""

      // Merge customFields into item_metadata for saving
      const dataToSave = {
        ...formData,
        path: folderPath, // Set path for compatibility
        item_metadata: {
          ...passwordData.item_metadata,
          customFields: formData.customFields,
          picture: formData.picture || passwordData.item_metadata?.picture
        }
      }
      onSave(dataToSave)
      console.log("Edit clicked")
    } catch (error) {
      console.log("Edit password error:", error)
    }
  }

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-start justify-center z-[100] p-4 overflow-y-auto pt-10 pb-10 custom-scrollbar">
      <div className="bg-[#1e1e1e] text-white border border-blue-500/30 rounded-2xl shadow-2xl w-full max-w-md my-8 overflow-hidden animate-in zoom-in-95 duration-200">
        <div className="flex justify-between items-center p-6 border-b border-white/10 sticky top-0 bg-[#1e1e1e] z-10 backdrop-blur-md">
          <div className="flex items-center gap-3">
            <h2 className="text-xl font-bold text-blue-400">Edit Records</h2>
            <button 
                type="button"
                onClick={() => {
                    const helpId = formData.category === "Health Insurance" || formData.category === "Health Records" ? "health" : "passwords";
                    onOpenHelp?.(helpId);
                }} 
                className="p-1 hover:text-blue-400 opacity-50 transition-opacity hover:opacity-100"
            >
                <HelpCircle className="h-4 w-4" />
            </button>
          </div>
          <button onClick={onClose} className="text-gray-400 hover:text-white p-2 hover:bg-white/5 rounded-full transition-colors">
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4">
          <div className="space-y-4">
            <div>
              <label htmlFor="title" className="block text-sm font-medium mb-1">
                Name
              </label>
              <input
                id="title"
                name="title"
                type="text"
                value={formData.title}
                onChange={handleChange}
                className="w-full px-3 py-2 bg-blue-600/10 border border-blue-500/30 rounded-md focus:outline-none focus:ring-2 focus:ring-[#007bff] text-white transition-all hover:bg-blue-600/20 autofill:shadow-[0_0_0_30px_#001a33_inset] autofill:[-webkit-text-fill-color:white]"
                placeholder="Item Name (e.g. Google)"
              />
            </div>

            <div>
              <label htmlFor="website" className="block text-sm font-medium mb-1">
                Website
              </label>
              <input
                id="website"
                name="website"
                type="text"
                value={formData.website}
                onChange={handleChange}
                className="w-full px-3 py-2 bg-blue-600/10 border border-blue-500/30 rounded-md focus:outline-none focus:ring-2 focus:ring-[#007bff] text-white transition-all hover:bg-blue-600/20 autofill:shadow-[0_0_0_30px_#001a33_inset] autofill:[-webkit-text-fill-color:white]"
                placeholder="shop.example"
              />
              <p className="text-[11px] text-gray-400 mt-1">Separate several addresses with commas.</p>
            </div>

            <div>
              <label htmlFor="username" className="block text-sm font-medium mb-1">
                Username
              </label>
              <input
                id="username"
                name="username"
                type="text"
                value={formData.username}
                onChange={handleChange}
                className="w-full px-3 py-2 bg-blue-600/10 border border-blue-500/30 rounded-md focus:outline-none focus:ring-2 focus:ring-[#007bff] text-white transition-all hover:bg-blue-600/20 autofill:shadow-[0_0_0_30px_#001a33_inset] autofill:[-webkit-text-fill-color:white]"
                placeholder="username@example.com"
              />
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-medium mb-1">
                Password
              </label>
              <PasswordInput
                id="password"
                name="password"
                value={formData.password}
                onChange={handleChange}
                className="w-full px-3 py-2 bg-blue-600/10 border border-blue-500/30 rounded-md focus:outline-none focus:ring-2 focus:ring-[#007bff] text-white transition-all hover:bg-blue-600/20 autofill:shadow-[0_0_0_30px_#001a33_inset] autofill:[-webkit-text-fill-color:white]"
                placeholder="Enter password"
              />
            </div>

            <div>
              <label htmlFor="category" className="block text-sm font-medium mb-1">
                Category
              </label>
              <select
                id="category"
                name="category"
                value={formData.category}
                onChange={handleChange}
                className="w-full px-3 py-2 bg-blue-600/10 border border-blue-500/30 rounded-md focus:outline-none focus:ring-2 focus:ring-[#007bff] text-white transition-all hover:bg-blue-600/20 autofill:shadow-[0_0_0_30px_#001a33_inset] autofill:[-webkit-text-fill-color:white]"
              >
                {categories.map((category) => (
                  <option key={category} value={category} className="bg-[#1e1e1e]">
                    {category}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="folder" className="block text-sm font-medium mb-1">
                Folder
              </label>
              <select
                id="folder_id"
                name="folder_id"
                value={formData.folder_id}
                onChange={handleChange}
                className="w-full px-3 py-2 bg-blue-600/10 border border-blue-500/30 rounded-md focus:outline-none focus:ring-2 focus:ring-[#007bff] text-white transition-all hover:bg-blue-600/20 autofill:shadow-[0_0_0_30px_#001a33_inset] autofill:[-webkit-text-fill-color:white]"
              >
                <option value="" className="bg-[#1e1e1e]">No folder (Root)</option>
                {folders.map((folder) => (
                  <option key={folder.id} value={folder.id} className="bg-[#1e1e1e]">
                    {folder.name || folder.path}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="picture" className="block text-sm font-medium mb-1">
                Picture (Optional)
              </label>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="flex items-center px-3 py-2 bg-blue-600/5 border border-blue-500/20 rounded-md hover:bg-blue-600/10 transition-all font-medium"
                >
                  <Image className="h-4 w-4 mr-2" />
                  {previewImage ? "Change Image" : "Upload Image"}
                </button>
                <input ref={fileInputRef} type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
                {previewImage && <span className="text-green-500 text-sm">Image uploaded</span>}
              </div>
              {previewImage && (
                <div className="mt-2">
                  <img
                    src={previewImage || "/placeholder.svg"}
                    alt="Preview"
                    className="h-20 object-contain rounded-md"
                  />
                </div>
              )}
            </div>

            <CustomFieldsSection
              fields={formData.customFields}
              onChange={handleCustomFieldsChange}
            />

            <div>
              <label htmlFor="notes" className="block text-sm font-medium mb-1">
                Notes
              </label>
              <textarea
                id="notes"
                name="notes"
                value={formData.notes}
                onChange={handleChange}
                rows={3}
                className="w-full px-3 py-2 bg-blue-600/10 border border-blue-500/30 rounded-md focus:outline-none focus:ring-2 focus:ring-[#007bff] text-white transition-all hover:bg-blue-600/20 autofill:shadow-[0_0_0_30px_#001a33_inset] autofill:[-webkit-text-fill-color:white]"
                placeholder="Add notes (optional)"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 mt-6">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-gray-600 hover:bg-gray-700 text-white rounded-md transition duration-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-[#007bff] hover:bg-blue-600 text-white rounded-md transition duration-200"
            >
              Save Changes
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}


Pod::Spec.new do |s|
  s.name = 'LocalOnly'
  s.version = '1.0.0'
  s.summary = 'Keeps saved patients on this phone, and behind its biometric check'
  s.license = 'AGPL-3.0-only'
  s.author = 'Rx Builder'
  s.homepage = 'https://github.com/niccoreyes/searchmedsfda'
  s.source = { git: '' }
  s.platforms = { ios: '16.4' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.swift'
end

# Writes PhoneTests.xcodeproj. Only needed when a file is added. With CocoaPods from Homebrew:
# GEM_HOME=$(ls -d /opt/homebrew/Cellar/cocoapods/*/libexec) /opt/homebrew/opt/ruby/bin/ruby make-project.rb
require 'xcodeproj'
Dir.chdir(__dir__)
project = Xcodeproj::Project.new('PhoneTests.xcodeproj')
target = project.new_target(:ui_test_bundle, 'PhoneTests', :ios, '17.0')
target.add_file_references([project.main_group.new_file('PhoneTests.swift')])
target.build_configurations.each { |c| c.build_settings.merge!('PRODUCT_BUNDLE_IDENTIFIER' => 'local.phonetests', 'GENERATE_INFOPLIST_FILE' => 'YES', 'SWIFT_VERSION' => '5.0', 'CODE_SIGNING_ALLOWED' => 'NO', 'TARGETED_DEVICE_FAMILY' => '1,2') }
project.save
scheme = Xcodeproj::XCScheme.new
scheme.add_build_target(target)
scheme.add_test_target(target)
scheme.save_as('PhoneTests.xcodeproj', 'PhoneTests')
